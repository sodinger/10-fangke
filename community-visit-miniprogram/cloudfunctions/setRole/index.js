// 云函数 setRole —— 管理员设置他人角色（主要是指定保安）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }

  if (!event.targetOpenid) return { ok: false, code: 'INVALID', msg: '缺少目标用户' }
  if (!['admin', 'guard', 'visitor'].includes(event.role)) {
    return { ok: false, code: 'INVALID', msg: '角色无效' }
  }

  try {
    const adminRes = await db.collection('app_roles').where({ _openid: OPENID, role: 'admin' }).limit(1).get()
    if (!adminRes.data.length) {
      return { ok: false, code: 'FORBIDDEN', msg: '只有管理员可以设置角色' }
    }

    const target = await db.collection('app_roles').where({ _openid: event.targetOpenid }).limit(1).get()
    const nickname = (event.nickname || '').trim()
    if (target.data.length) {
      await db.collection('app_roles').doc(target.data[0]._id).update({
        data: { role: event.role, nickname, updatedAt: Date.now() }
      })
    } else {
      await db.collection('app_roles').add({
        data: {
          _openid: event.targetOpenid,
          role: event.role,
          nickname,
          createdAt: Date.now()
        }
      })
    }
    return { ok: true, data: { openid: event.targetOpenid, role: event.role } }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '设置失败' }
  }
}
