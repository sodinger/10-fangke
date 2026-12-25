// 云函数 gateStats —— 门口通行看板（管理员看全部，门卫看负责门口）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const $ = db.command.aggregate

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }

  try {
    const roleRes = await db.collection('app_roles').where({ _openid: OPENID }).limit(1).get()
    const roleDoc = roleRes.data[0]
    const role = roleDoc && roleDoc.role
    if (!['admin', 'guard'].includes(role)) {
      return { ok: false, code: 'FORBIDDEN', msg: '只有工作人员可查看看板' }
    }

    // 今日 0 点时间戳（北京时间 UTC+8）
    const now = Date.now()
    const tzOffset = 8 * 60 * 60 * 1000
    const todayStart = Math.floor((now + tzOffset) / 86400000) * 86400000 - tzOffset
    const communityId = event.communityId || ''

    // 门卫只能看负责门口
    let gateIds = []
    if (role === 'guard') {
      gateIds = roleDoc.managedGateIds || []
      if (!gateIds.length) return { ok: true, data: { gates: [], totalToday: 0 } }
    }

    // 取门口列表
    let gateWhere = {}
    if (communityId) gateWhere.communityId = communityId
    if (role === 'guard') gateWhere._id = db.command.in(gateIds)
    const gatesRes = await db.collection('gates').where(gateWhere).limit(200).get()
    const gates = gatesRes.data

    // 附带小区名称：门口可能重名，看板需以「小区+门口」区分
    const communitiesRes = await db.collection('communities').limit(100).get()
    const communityNameMap = {}
    communitiesRes.data.forEach(c => { communityNameMap[c._id] = c.name })

    // 逐个门口统计（数据量小，逐个 count 更稳，避免聚合管道版本差异）
    const result = []
    for (const g of gates) {
      const base = Object.assign({ communityId: g.communityId }, { gateId: g._id })
      const todayWhere = Object.assign({}, base, { createdAt: db.command.gte(todayStart) })
      const pendingWhere = Object.assign({}, base, { status: 'pending' })
      const approvedWhere = Object.assign({}, base, { status: 'approved' })
      const rejectedWhere = Object.assign({}, base, { status: 'rejected' })
      const [todayC, pendingC, approvedC, rejectedC] = await Promise.all([
        db.collection('entry_records').where(todayWhere).count(),
        db.collection('entry_records').where(pendingWhere).count(),
        db.collection('entry_records').where(approvedWhere).count(),
        db.collection('entry_records').where(rejectedWhere).count()
      ])
      result.push({
        gateId: g._id,
        gateName: g.name,
        communityId: g.communityId,
        communityName: communityNameMap[g.communityId] || '',
        today: todayC.total,
        pending: pendingC.total,
        approved: approvedC.total,
        rejected: rejectedC.total
      })
    }

    const totalToday = result.reduce((s, g) => s + g.today, 0)
    return { ok: true, data: { gates: result, totalToday } }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '统计失败' }
  }
}
