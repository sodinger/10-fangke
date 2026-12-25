// 云函数 login —— 获取 openid 与角色
// 关键：openid 来自云函数上下文，前端无法伪造；访客免登录也能识别身份。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async () => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) {
    return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }
  }

  try {
    const roleRes = await db.collection('app_roles').where({ _openid: OPENID }).limit(1).get()
    const roleDoc = roleRes.data[0]
    const role = roleDoc && roleDoc.role ? roleDoc.role : 'visitor'

    // 记录/更新用户最后登录时间
    const userRes = await db.collection('app_users').where({ _openid: OPENID }).limit(1).get()
    const now = Date.now()
    if (userRes.data.length) {
      await db.collection('app_users').doc(userRes.data[0]._id).update({
        data: { lastLogin: now }
      })
    } else {
      await db.collection('app_users').add({
        data: { _openid: OPENID, nickname: '', lastLogin: now, createdAt: now }
      })
    }

    return {
      ok: true,
      data: {
        openid: OPENID,
        role,
        nickname: roleDoc ? roleDoc.nickname || '' : '',
        isStaff: role === 'guard' || role === 'admin',
        managedGateIds: roleDoc && roleDoc.managedGateIds ? roleDoc.managedGateIds : [],
        communityId: roleDoc && roleDoc.communityId ? roleDoc.communityId : ''
      }
    }
  } catch (err) {
    return { ok: false, code: 'DB_ERROR', msg: err.message || '查询身份失败' }
  }
}
