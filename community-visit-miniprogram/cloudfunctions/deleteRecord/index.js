// 云函数 deleteRecord —— 仅管理员可删除记录
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }
  if (!event.recordId) return { ok: false, code: 'INVALID', msg: '缺少记录编号' }

  try {
    const adminRes = await db.collection('app_roles').where({ _openid: OPENID, role: 'admin' }).limit(1).get()
    if (!adminRes.data.length) {
      return { ok: false, code: 'FORBIDDEN', msg: '只有管理员可以删除记录' }
    }
    await db.collection('entry_records').doc(event.recordId).remove()
    return { ok: true, data: { recordId: event.recordId } }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '删除失败' }
  }
}
