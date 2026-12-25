// 云函数 claimAdmin —— 首个管理员申领（引导流程）
// 解决文档里"管理员 uid 待真机验证"的问题：
// 首次部署时 app_roles 无 admin，第一个申领的人成为管理员；之后关闭入口。
// 安全兜底：需匹配部署时设置的 BOOTSTRAP_KEY（在下方常量修改）。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// !! 部署前务必改成你自己的口令，并在前端 role-manage 输入相同口令 !!
const BOOTSTRAP_KEY = 'change-me-admin-key'

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }

  if (!event.key || event.key !== BOOTSTRAP_KEY) {
    return { ok: false, code: 'BAD_KEY', msg: '口令不正确' }
  }

  try {
    const adminRes = await db.collection('app_roles').where({ role: 'admin' }).limit(1).get()
    if (adminRes.data.length) {
      return { ok: false, code: 'ALREADY', msg: '管理员已存在，申领通道已关闭' }
    }

    const mine = await db.collection('app_roles').where({ _openid: OPENID }).limit(1).get()
    if (mine.data.length) {
      await db.collection('app_roles').doc(mine.data[0]._id).update({
        data: { role: 'admin', nickname: '管理员', updatedAt: Date.now() }
      })
    } else {
      await db.collection('app_roles').add({
        data: { _openid: OPENID, role: 'admin', nickname: '管理员', createdAt: Date.now() }
      })
    }
    return { ok: true, data: { openid: OPENID, role: 'admin' } }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '申领失败' }
  }
}
