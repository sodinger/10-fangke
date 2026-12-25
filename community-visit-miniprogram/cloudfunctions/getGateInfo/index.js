// 云函数 getGateInfo —— 根据门口ID查门口+小区信息（访客免登录可用）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event) => {
  // 访客免登录，不校验角色；门口本身非敏感信息
  if (!event.gateId) return { ok: false, code: 'INVALID', msg: '缺少门口编号' }

  try {
    const gate = await db.collection('gates').doc(event.gateId).get()
    if (!gate.data) return { ok: false, code: 'NOT_FOUND', msg: '门口不存在' }

    const c = await db.collection('communities').doc(gate.data.communityId).get()
    return {
      ok: true,
      data: {
        gateId: gate.data._id,
        gateName: gate.data.name,
        communityId: gate.data.communityId,
        communityName: c.data ? c.data.name : ''
      }
    }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '查询失败' }
  }
}
