// 云函数 getRecords —— 按角色查询登记记录
// 访客：只看 visitorId = 自己；保安/管理员：全部记录。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }

  try {
    const roleRes = await db.collection('app_roles').where({ _openid: OPENID }).limit(1).get()
    const roleDoc = roleRes.data[0]
    const role = roleDoc && roleDoc.role || 'visitor'
    const isAdmin = role === 'admin'
    const isGuard = role === 'guard'

    let where = {}
    if (event.status && ['pending', 'approved', 'rejected'].includes(event.status)) {
      where.status = event.status
    }

    if (isGuard) {
      // 门卫只看自己负责门口的记录（核心权限）
      const gateIds = roleDoc.managedGateIds || []
      if (!gateIds.length) {
        return { ok: true, data: { records: [], role } }
      }
      where.gateId = db.command.in(gateIds)
    } else if (isAdmin) {
      // 管理员看全部，可按小区/门口筛选
      if (event.communityId) where.communityId = event.communityId
      if (event.gateId) where.gateId = event.gateId
    } else {
      // 访客强隔离：只能看自己的
      where.visitorId = OPENID
    }

    const res = await db.collection('entry_records')
      .where(where)
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get()

    // 附带小区名称，便于记录列表/审核页以【小区+门口】区分重名门口
    const communityNameMap = {}
    try {
      const communities = await db.collection('communities').limit(200).get()
      communities.data.forEach(c => { communityNameMap[c._id] = c.name || '' })
    } catch (e) {
      // 集合缺失时降级为空映射，不影响记录查询
    }
    const records = res.data.map(r => Object.assign({}, r, {
      communityName: communityNameMap[r.communityId] || ''
    }))

    return { ok: true, data: { records, role } }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '查询失败' }
  }
}
