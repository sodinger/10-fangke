// 云函数 staffManage —— 工作人员（管理员/门卫）列表 + 新增/编辑/删除（仅管理员）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

async function isAdmin(openid) {
  const r = await db.collection('app_roles').where({ _openid: openid, role: 'admin' }).limit(1).get()
  return r.data.length > 0
}

// 兜底：gates 集合不存在时自动创建
async function ensureGates() {
  try { await db.createCollection('gates') } catch (e) {}
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }

  try {
    if (!(await isAdmin(OPENID))) {
      return { ok: false, code: 'FORBIDDEN', msg: '只有管理员可以管理工作人员' }
    }
    await ensureGates()

    const action = event.action || 'list'

    // ---------- 列表：所有工作人员（admin + guard），带门口名称 ----------
    if (action === 'list') {
      const [rolesRes, gatesRes] = await Promise.all([
        db.collection('app_roles').where({ role: db.command.in(['admin', 'guard']) }).limit(200).get(),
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
      const staff = rolesRes.data.map(r => {
        const gateIds = r.managedGateIds || []
        return {
          _id: r._id,
          openid: r._openid,
          role: r.role,
          nickname: r.nickname || '',
          managedGateIds: gateIds,
          gateNames: gateIds.map(id => {
            const g = gateNameMap[id]
            if (!g) return ''
            return `【${communityNameMap[g.communityId] || '未分组'}】${g.name}`
          }).filter(Boolean).join('、')
        }
      })
      // 自己排在最前，方便识别
      staff.sort((a, b) => (a.openid === OPENID ? -1 : 0) - (b.openid === OPENID ? -1 : 0))
      return { ok: true, data: { staff, isSelf: OPENID } }
    }

    // ---------- 新增 / 编辑 ----------
    if (action === 'save') {
      const targetOpenid = (event.targetOpenid || '').trim()
      const role = event.role
      if (!targetOpenid) return { ok: false, code: 'INVALID', msg: '缺少工作人员 openid' }
      if (!['admin', 'guard'].includes(role)) return { ok: false, code: 'INVALID', msg: '角色无效' }

      const gateIds = Array.isArray(event.gateIds) ? [...new Set(event.gateIds)] : []

      // 校验门口存在
      if (gateIds.length) {
        const gRes = await db.collection('gates').where({ _id: db.command.in(gateIds) }).limit(200).get()
        if (gRes.data.length !== gateIds.length) {
          return { ok: false, code: 'INVALID', msg: '部分门口不存在，请刷新后重试' }
        }
      }

      // 找到目标记录
      const target = await db.collection('app_roles').where({ _openid: targetOpenid }).limit(1).get()
      const isNew = target.data.length === 0

      // 安全：不能把自己从管理员降级为门卫
      if (targetOpenid === OPENID && role !== 'admin' && !isNew) {
        return { ok: false, code: 'FORBIDDEN', msg: '不能降级自己的管理员身份' }
      }

      // 安全：不能把最后一个管理员降为门卫
      if (!isNew && target.data[0].role === 'admin' && role === 'guard') {
        const adminRes = await db.collection('app_roles').where({ role: 'admin' }).count()
        if (adminRes.total <= 1) {
          return { ok: false, code: 'FORBIDDEN', msg: '不能降级最后一名管理员' }
        }
      }

      const data = {
        role,
        nickname: (event.nickname || '').trim(),
        updatedAt: Date.now()
      }
      // 门卫才需要 managedGateIds；管理员清空（管理员看全部）
      data.managedGateIds = role === 'guard' ? gateIds : []

      if (isNew) {
        await db.collection('app_roles').add({
          data: Object.assign({ _openid: targetOpenid, createdAt: Date.now() }, data)
        })
      } else {
        await db.collection('app_roles').doc(target.data[0]._id).update({ data })
      }
      return { ok: true, data: { openid: targetOpenid, role, created: isNew } }
    }

    // ---------- 删除角色（变回普通访客） ----------
    if (action === 'delete') {
      const targetOpenid = (event.targetOpenid || '').trim()
      if (!targetOpenid) return { ok: false, code: 'INVALID', msg: '缺少工作人员 openid' }

      // 安全：不能删除自己
      if (targetOpenid === OPENID) {
        return { ok: false, code: 'FORBIDDEN', msg: '不能删除自己' }
      }

      const target = await db.collection('app_roles').where({ _openid: targetOpenid }).limit(1).get()
      if (!target.data.length) return { ok: false, code: 'NOT_FOUND', msg: '工作人员不存在' }

      // 安全：不能删除最后一个管理员
      if (target.data[0].role === 'admin') {
        const adminRes = await db.collection('app_roles').where({ role: 'admin' }).count()
        if (adminRes.total <= 1) {
          return { ok: false, code: 'FORBIDDEN', msg: '不能删除最后一名管理员' }
        }
      }

      await db.collection('app_roles').doc(target.data[0]._id).remove()
      return { ok: true, data: {} }
    }

    return { ok: false, code: 'INVALID', msg: '未知操作' }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '操作失败' }
  }
}
