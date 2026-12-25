// 云函数 gateManage —— 门口增删改查 + 生成门口登记码（仅管理员）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

async function isAdmin(openid) {
  const r = await db.collection('app_roles').where({ _openid: openid, role: 'admin' }).limit(1).get()
  return r.data.length > 0
}

// 兜底：确保 gates 集合存在，避免漏执行 initDatabase 时报 -502005
async function ensureGates() {
  try {
    await db.createCollection('gates')
  } catch (e) {
    // -501001 / already exists 视为已存在，忽略
  }
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }

  try {
    if (!(await isAdmin(OPENID))) {
      return { ok: false, code: 'FORBIDDEN', msg: '只有管理员可以管理门口' }
    }

    await ensureGates()

    const action = event.action || 'list'

    if (action === 'list') {
      let where = {}
      if (event.communityId) where.communityId = event.communityId
      const r = await db.collection('gates').where(where).orderBy('createdAt', 'asc').limit(200).get()
      // 附带小区名称
      const communities = await db.collection('communities').limit(100).get()
      const nameMap = {}
      communities.data.forEach(c => { nameMap[c._id] = c.name })
      const gates = r.data.map(g => Object.assign({}, g, { communityName: nameMap[g.communityId] || '' }))
      return { ok: true, data: { gates } }
    }

    if (action === 'add') {
      if (!event.communityId) return { ok: false, code: 'INVALID', msg: '缺少小区编号' }
      const name = (event.name || '').trim()
      if (!name) return { ok: false, code: 'INVALID', msg: '请填写门口名称' }
      // 校验小区存在
      const c = await db.collection('communities').doc(event.communityId).get()
      if (!c.data) return { ok: false, code: 'INVALID', msg: '小区不存在' }
      // 防重：同一小区下门口名称唯一（不同小区可同名）
      const dup = await db.collection('gates').where({ communityId: event.communityId, name }).limit(1).get()
      if (dup.data.length > 0) {
        return { ok: false, code: 'DUPLICATE', msg: `「${event.communityId ? (c.data.name || '该小区') : '该小区'}」下已存在门口「${name}」，请勿重复添加` }
      }
      const now = Date.now()
      const add = await db.collection('gates').add({
        data: {
          communityId: event.communityId,
          name,
          note: (event.note || '').trim(),
          createdAt: now
        }
      })
      return { ok: true, data: { gateId: add._id } }
    }

    if (action === 'update') {
      if (!event.gateId) return { ok: false, code: 'INVALID', msg: '缺少门口编号' }
      const name = (event.name || '').trim()
      if (!name) return { ok: false, code: 'INVALID', msg: '请填写门口名称' }
      // 防重：改名后不能与同小区其他门口重名（排除自身）
      const cur = await db.collection('gates').doc(event.gateId).get()
      if (!cur.data) return { ok: false, code: 'NOT_FOUND', msg: '门口不存在' }
      const dup = await db.collection('gates').where({ communityId: cur.data.communityId, name }).limit(2).get()
      if (dup.data.some(g => g._id !== event.gateId)) {
        return { ok: false, code: 'DUPLICATE', msg: `该小区下已存在门口「${name}」，请勿重名` }
      }
      await db.collection('gates').doc(event.gateId).update({
        data: { name, note: (event.note || '').trim(), updatedAt: Date.now() }
      })
      return { ok: true, data: {} }
    }

    if (action === 'delete') {
      if (!event.gateId) return { ok: false, code: 'INVALID', msg: '缺少门口编号' }
      // 从所有门卫的 managedGateIds 中移除该门口
      const guards = await db.collection('app_roles').where({ role: 'guard' }).limit(200).get()
      for (const g of guards.data) {
        const ids = (g.managedGateIds || []).filter(id => id !== event.gateId)
        if (ids.length !== (g.managedGateIds || []).length) {
          await db.collection('app_roles').doc(g._id).update({ data: { managedGateIds: ids } })
        }
      }
      await db.collection('gates').doc(event.gateId).remove()
      return { ok: true, data: {} }
    }

    if (action === 'dedupe') {
      // 合并同一小区下的同名门口：保留 createdAt 最早的一条，
      // 把登记记录归属与门卫负责门口迁移到保留门口，再删除多余门口。
      if (!event.communityId) return { ok: false, code: 'INVALID', msg: '缺少小区编号' }
      const all = await db.collection('gates')
        .where({ communityId: event.communityId }).orderBy('createdAt', 'asc').limit(200).get()
      const groups = {}
      all.data.forEach(g => {
        const key = (g.name || '').trim()
        if (!groups[key]) groups[key] = []
        groups[key].push(g)
      })
      let mergedGroups = 0
      let removedGates = 0
      for (const key of Object.keys(groups)) {
        const arr = groups[key]
        if (arr.length < 2) continue
        const keeper = arr[0]
        const dupIds = arr.slice(1).map(g => g._id)
        // 门卫负责门口：重复 id 换成 keeper，并去重
        const guards = await db.collection('app_roles').where({ role: 'guard' }).limit(200).get()
        for (const gd of guards.data) {
          const old = gd.managedGateIds || []
          const next = Array.from(new Set(old.map(id => dupIds.includes(id) ? keeper._id : id)))
          if (next.length !== old.length || next.some((id, i) => id !== old[i])) {
            await db.collection('app_roles').doc(gd._id).update({ data: { managedGateIds: next } })
          }
        }
        // 登记记录归属：重复门口改到 keeper，gateName 与 keeper 保持一致
        for (const dupId of dupIds) {
          const recs = await db.collection('entry_records').where({ gateId: dupId }).limit(500).get()
          for (const r of recs.data) {
            await db.collection('entry_records').doc(r._id).update({
              data: { gateId: keeper._id, gateName: keeper.name }
            })
          }
          await db.collection('gates').doc(dupId).remove()
          removedGates++
        }
        mergedGroups++
      }
      return { ok: true, data: { mergedGroups, removedGates } }
    }

    if (action === 'qrcode') {
      // 生成门口登记码：scene = g_<gateId>，扫码直达登记页
      if (!event.gateId) return { ok: false, code: 'INVALID', msg: '缺少门口编号' }
      const gate = await db.collection('gates').doc(event.gateId).get()
      if (!gate.data) return { ok: false, code: 'NOT_FOUND', msg: '门口不存在' }
      const res = await cloud.openapi.wxacode.getUnlimited({
        scene: ('g_' + event.gateId).slice(0, 32),
        page: 'pages/submit-form/submit-form',
        checkPath: false,
        width: 280
      })
      const upload = await cloud.uploadFile({
        cloudPath: `qrcodes/gate_${event.gateId}_${Date.now()}.png`,
        fileContent: res.buffer
      })
      const urlRes = await cloud.getTempFileURL({ fileList: [upload.fileID] })
      const fileUrl = urlRes.fileList && urlRes.fileList[0] && urlRes.fileList[0].tempFileURL
      return { ok: true, data: { url: fileUrl, fileID: upload.fileID, scene: 'g_' + event.gateId } }
    }

    return { ok: false, code: 'INVALID', msg: '未知操作' }
  } catch (e) {
    return { ok: false, code: 'QR_OR_DB_ERROR', msg: e.message || '操作失败' }
  }
}
