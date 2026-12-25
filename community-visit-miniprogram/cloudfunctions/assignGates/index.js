// 云函数 assignGates —— 管理员给门卫分配负责的门口（支持多个）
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

  if (!event.targetOpenid) return { ok: false, code: 'INVALID', msg: '请选择门卫' }

  try {
    if (!(await isAdmin(OPENID))) {
      return { ok: false, code: 'FORBIDDEN', msg: '只有管理员可以分配门口' }
    }

    // 查询某门卫当前负责的门口（用于回显）
    if (event.action === 'get') {
      const r = await db.collection('app_roles').where({ _openid: event.targetOpenid }).limit(1).get()
      const doc = r.data[0]
      return {
        ok: true,
        data: {
          managedGateIds: doc && doc.managedGateIds || [],
          role: doc && doc.role || '',
          nickname: doc && doc.nickname || ''
        }
      }
    }

    if (!Array.isArray(event.gateIds)) return { ok: false, code: 'INVALID', msg: '门口列表格式错误' }

    // 校验所有 gateId 真实存在
    const gateIds = [...new Set(event.gateIds)]
    if (gateIds.length) {
      const gates = await db.collection('gates').where({ _id: db.command.in(gateIds) }).limit(200).get()
      if (gates.data.length !== gateIds.length) {
        return { ok: false, code: 'INVALID', msg: '部分门口不存在' }
      }
    }

    const target = await db.collection('app_roles').where({ _openid: event.targetOpenid }).limit(1).get()
    const data = {
      role: 'guard',
      managedGateIds: gateIds,
      nickname: (event.nickname || '').trim(),
      updatedAt: Date.now()
    }
    if (target.data.length) {
      await db.collection('app_roles').doc(target.data[0]._id).update({ data })
    } else {
      await db.collection('app_roles').add({
        data: Object.assign({ _openid: event.targetOpenid, createdAt: Date.now() }, data)
      })
    }
    return { ok: true, data: { openid: event.targetOpenid, managedGateIds: gateIds } }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '分配失败' }
  }
}
