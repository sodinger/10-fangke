// 云函数 reviewRecord —— 保安/管理员审核登记
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }

  if (!['approved', 'rejected'].includes(event.decision)) {
    return { ok: false, code: 'INVALID', msg: '审核结果无效' }
  }
  if (!event.recordId) {
    return { ok: false, code: 'INVALID', msg: '缺少记录编号' }
  }

  try {
    // 服务端校验角色
    const roleRes = await db.collection('app_roles').where({ _openid: OPENID }).limit(1).get()
    const roleDoc = roleRes.data[0]
    const role = roleDoc && roleDoc.role
    if (!['guard', 'admin'].includes(role)) {
      return { ok: false, code: 'FORBIDDEN', msg: '只有保安或管理员可以审核' }
    }

    const old = await db.collection('entry_records').doc(event.recordId).get()
    if (!old.data) return { ok: false, code: 'NOT_FOUND', msg: '记录不存在' }
    if (old.data.status !== 'pending') {
      return { ok: false, code: 'LOCKED', msg: '该登记已审核，不能重复操作' }
    }

    // 门卫只能审核自己负责门口的记录；管理员不受限
    if (role === 'guard') {
      const gateIds = roleDoc.managedGateIds || []
      if (!gateIds.length || !gateIds.includes(old.data.gateId)) {
        return { ok: false, code: 'FORBIDDEN', msg: '该记录不属于你负责的门口' }
      }
    }

    await db.collection('entry_records').doc(event.recordId).update({
      data: {
        status: event.decision,
        reviewedBy: OPENID,
        reviewedAt: Date.now(),
        reviewNote: (event.note || '').trim(),
        updatedAt: Date.now()
      }
    })
    return { ok: true, data: { recordId: event.recordId, status: event.decision } }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '审核失败' }
  }
}
