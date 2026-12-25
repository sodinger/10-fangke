// 云函数 communityManage —— 小区档案增删改查（仅管理员）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

async function isAdmin(openid) {
  const r = await db.collection('app_roles').where({ _openid: openid, role: 'admin' }).limit(1).get()
  return r.data.length > 0
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }

  try {
    if (!(await isAdmin(OPENID))) {
      return { ok: false, code: 'FORBIDDEN', msg: '只有管理员可以管理小区' }
    }

    const action = event.action || 'list'

    if (action === 'list') {
      const r = await db.collection('communities').orderBy('createdAt', 'asc').limit(100).get()
      return { ok: true, data: { communities: r.data } }
    }

    if (action === 'add') {
      const name = (event.name || '').trim()
      if (!name) return { ok: false, code: 'INVALID', msg: '请填写小区名称' }
      const now = Date.now()
      const add = await db.collection('communities').add({
        data: {
          name,
          address: (event.address || '').trim(),
          adminOpenid: OPENID,
          createdAt: now
        }
      })
      return { ok: true, data: { communityId: add._id } }
    }

    if (action === 'update') {
      if (!event.communityId) return { ok: false, code: 'INVALID', msg: '缺少小区编号' }
      const name = (event.name || '').trim()
      if (!name) return { ok: false, code: 'INVALID', msg: '请填写小区名称' }
      await db.collection('communities').doc(event.communityId).update({
        data: { name, address: (event.address || '').trim(), updatedAt: Date.now() }
      })
      return { ok: true, data: {} }
    }

    if (action === 'delete') {
      if (!event.communityId) return { ok: false, code: 'INVALID', msg: '缺少小区编号' }
      // 存在门口时禁止删除，避免门口变成孤儿数据
      const gateRes = await db.collection('gates').where({ communityId: event.communityId }).limit(1).get()
      if (gateRes.data.length) {
        return { ok: false, code: 'HAS_GATES', msg: '请先删除该小区下的所有门口' }
      }
      await db.collection('communities').doc(event.communityId).remove()
      return { ok: true, data: {} }
    }

    return { ok: false, code: 'INVALID', msg: '未知操作' }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '操作失败' }
  }
}
