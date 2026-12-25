// 云函数 submitRecord —— 访客登记 / 修改登记
// 新增后状态为 pending；修改仅在 pending/rejected 时允许，且改后重置为 pending。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const TIME_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/

function validate(data) {
  if (!data.communityId) return '请选择小区'
  if (!data.gateId) return '请选择门口'
  if (!data.name || !data.name.trim()) return '请填写访客姓名'
  if (!data.phone || !/^1\d{10}$/.test(data.phone)) return '请填写正确的 11 位手机号'
  if (!data.reason || !data.reason.trim()) return '请填写出入事由'
  if (!data.visitStart || !TIME_RE.test(data.visitStart)) return '请填写访问开始时间'
  if (!data.visitEnd || !TIME_RE.test(data.visitEnd)) return '请填写访问结束时间'
  const s = new Date(data.visitStart.replace(/-/g, '/')).getTime()
  const e = new Date(data.visitEnd.replace(/-/g, '/')).getTime()
  if (isNaN(s) || isNaN(e)) return '时间格式不正确'
  if (e < s) return '结束时间不得早于开始时间'
  if (data.plateNo && data.plateNo.length > 20) return '车牌号过长'
  return null
}

function clean(data) {
  return {
    communityId: data.communityId || 'default',
    gateId: data.gateId || '',
    gateName: data.gateName || '',
    plateNo: (data.plateNo || '').trim().toUpperCase(),
    name: data.name.trim(),
    phone: data.phone.trim(),
    reason: data.reason.trim(),
    visitStart: data.visitStart,
    visitEnd: data.visitEnd,
    updatedAt: Date.now()
  }
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }

  const err = validate(event)
  if (err) return { ok: false, code: 'INVALID', msg: err }

  const payload = clean(event)
  const now = Date.now()

  try {
    // 服务端反查门口归属，覆盖前端传值，防止伪造小区/门口
    const gate = await db.collection('gates').doc(event.gateId).get()
    if (!gate.data) return { ok: false, code: 'INVALID', msg: '门口不存在，请重新选择' }
    if (gate.data.communityId !== event.communityId) {
      return { ok: false, code: 'INVALID', msg: '门口与小区不匹配，请重新选择' }
    }
    payload.gateId = gate.data._id
    payload.gateName = gate.data.name
    payload.communityId = gate.data.communityId

    if (event.action === 'update') {
      if (!event.recordId) return { ok: false, code: 'INVALID', msg: '缺少记录编号' }
      const old = await db.collection('entry_records').doc(event.recordId).get()
      if (!old.data) return { ok: false, code: 'NOT_FOUND', msg: '记录不存在' }
      // 服务端强隔离：只有本人可改
      if (old.data.visitorId !== OPENID) {
        return { ok: false, code: 'FORBIDDEN', msg: '只能修改自己的登记' }
      }
      if (!['pending', 'rejected'].includes(old.data.status)) {
        return { ok: false, code: 'LOCKED', msg: '已通过的登记不可修改' }
      }
      await db.collection('entry_records').doc(event.recordId).update({
        data: Object.assign({}, payload, {
          status: 'pending',
          reviewedBy: null,
          reviewedAt: null,
          reviewNote: ''
        })
      })
      return { ok: true, data: { recordId: event.recordId, status: 'pending' } }
    }

    // create
    const addRes = await db.collection('entry_records').add({
      data: Object.assign({}, payload, {
        visitorId: OPENID,
        status: 'pending',
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: '',
        createdAt: now
      })
    })
    return { ok: true, data: { recordId: addRes._id, status: 'pending' } }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '提交失败' }
  }
}
