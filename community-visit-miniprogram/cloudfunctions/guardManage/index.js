// 云函数 guardManage —— 门卫管理（列表/工作量/新增编辑/删除/审核记录追溯），仅管理员
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

async function isAdmin(openid) {
  const r = await db.collection('app_roles').where({ _openid: openid, role: 'admin' }).limit(1).get()
  return r.data.length > 0
}

// 兜底：集合不存在时自动创建，避免漏执行 initDatabase 报 -502005
async function ensureCollection(name) {
  try { await db.createCollection(name) } catch (e) {}
}

// 今日 0 点时间戳（北京时间 UTC+8）
function todayStartTs() {
  const tzOffset = 8 * 60 * 60 * 1000
  return Math.floor((Date.now() + tzOffset) / 86400000) * 86400000 - tzOffset
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }

  try {
    if (!(await isAdmin(OPENID))) {
      return { ok: false, code: 'FORBIDDEN', msg: '只有管理员可以管理门卫' }
    }
    await ensureCollection('gates')
    await ensureCollection('entry_records')

    const action = event.action || 'list'

    // ---------- 列表：门卫 + 负责门口 + 工作量 ----------
    if (action === 'list') {
      const [rolesRes, gatesRes] = await Promise.all([
        db.collection('app_roles').where({ role: 'guard' }).limit(200).get(),
        db.collection('gates').limit(500).get()
      ])
      const gateNameMap = {}
      gatesRes.data.forEach(g => { gateNameMap[g._id] = g })
      const communityNameMap = {}
      try {
        const communities = await db.collection('communities').limit(200).get()
        communities.data.forEach(c => { communityNameMap[c._id] = c.name || '' })
      } catch (e) {
        // 集合缺失时降级为「未分组」
      }

      const todayStart = todayStartTs()
      const guards = []
      for (const r of rolesRes.data) {
        const gateIds = r.managedGateIds || []
        const gateNames = gateIds.map(id => {
          const g = gateNameMap[id]
          if (!g) return ''
          return `【${communityNameMap[g.communityId] || '未分组'}】${g.name}`
        }).filter(Boolean).join('、')

        // 待审：负责门口内的 pending 记录
        let pending = 0
        if (gateIds.length) {
          pending = (await db.collection('entry_records')
            .where({ status: 'pending', gateId: _.in(gateIds) }).count()).total
        }
        // 今日已审 / 累计审核：按 reviewedBy 归属统计
        const [todayReviewed, totalReviewed] = await Promise.all([
          db.collection('entry_records').where({ reviewedBy: r._openid, reviewedAt: _.gte(todayStart) }).count(),
          db.collection('entry_records').where({ reviewedBy: r._openid }).count()
        ])

        guards.push({
          _id: r._id,
          openid: r._openid,
          nickname: r.nickname || '',
          managedGateIds: gateIds,
          gateNames,
          pending,
          todayReviewed: todayReviewed.total,
          totalReviewed: totalReviewed.total
        })
      }
      return { ok: true, data: { guards, isSelf: OPENID } }
    }

    // ---------- 新增 / 编辑门卫（强制 role=guard） ----------
    if (action === 'save') {
      const targetOpenid = (event.targetOpenid || '').trim()
      if (!targetOpenid) return { ok: false, code: 'INVALID', msg: '缺少门卫 openid' }

      const gateIds = Array.isArray(event.gateIds) ? [...new Set(event.gateIds)] : []
      if (gateIds.length) {
        const gRes = await db.collection('gates').where({ _id: _.in(gateIds) }).limit(200).get()
        if (gRes.data.length !== gateIds.length) {
          return { ok: false, code: 'INVALID', msg: '部分门口不存在，请刷新后重试' }
        }
      }

      const target = await db.collection('app_roles').where({ _openid: targetOpenid }).limit(1).get()
      const isNew = target.data.length === 0
      const data = {
        role: 'guard',
        nickname: (event.nickname || '').trim(),
        managedGateIds: gateIds,
        updatedAt: Date.now()
      }

      if (isNew) {
        await db.collection('app_roles').add({
          data: Object.assign({ _openid: targetOpenid, createdAt: Date.now() }, data)
        })
      } else {
        // 安全：不能把管理员改成门卫（降级走角色管理页，且需保留最后一名管理员）
        if (target.data[0].role === 'admin') {
          return { ok: false, code: 'FORBIDDEN', msg: '该成员是管理员，请在角色管理中调整' }
        }
        await db.collection('app_roles').doc(target.data[0]._id).update({ data })
      }
      return { ok: true, data: { openid: targetOpenid, created: isNew } }
    }

    // ---------- 删除门卫（变回普通访客） ----------
    if (action === 'delete') {
      const targetOpenid = (event.targetOpenid || '').trim()
      if (!targetOpenid) return { ok: false, code: 'INVALID', msg: '缺少门卫 openid' }
      if (targetOpenid === OPENID) {
        return { ok: false, code: 'FORBIDDEN', msg: '不能删除自己' }
      }
      const target = await db.collection('app_roles').where({ _openid: targetOpenid }).limit(1).get()
      if (!target.data.length || target.data[0].role !== 'guard') {
        return { ok: false, code: 'NOT_FOUND', msg: '门卫不存在' }
      }
      await db.collection('app_roles').doc(target.data[0]._id).remove()
      return { ok: true, data: {} }
    }

    // ---------- 审核记录追溯：某门卫审核过哪些记录 ----------
    if (action === 'history') {
      const targetOpenid = (event.targetOpenid || '').trim()
      if (!targetOpenid) return { ok: false, code: 'INVALID', msg: '缺少门卫 openid' }
      const res = await db.collection('entry_records')
        .where({ reviewedBy: targetOpenid })
        .orderBy('reviewedAt', 'desc')
        .limit(50)
        .get()
      const gatesRes = await db.collection('gates').limit(500).get()
      const gateNameMap = {}
      const gateCommunityMap = {}
      gatesRes.data.forEach(g => {
        gateNameMap[g._id] = g.name
        gateCommunityMap[g._id] = g.communityId
      })
      const communityNameMap = {}
      try {
        const communities = await db.collection('communities').limit(200).get()
        communities.data.forEach(c => { communityNameMap[c._id] = c.name || '' })
      } catch (e) {
        // 集合缺失时降级为空映射
      }
      const records = res.data.map(r => ({
        _id: r._id,
        name: r.name || '',
        plateNo: r.plateNo || '',
        gateName: gateNameMap[r.gateId] || '',
        communityName: communityNameMap[r.communityId || gateCommunityMap[r.gateId]] || '',
        status: r.status,
        reviewNote: r.reviewNote || '',
        reviewedAt: r.reviewedAt || 0
      }))
      return { ok: true, data: { records } }
    }

    return { ok: false, code: 'INVALID', msg: '未知操作' }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '操作失败' }
  }
}
