// 云函数 getLocationOptions —— 访客免登录获取「小区 + 门口」可选列表
// 小区/门口本身非敏感信息，不校验角色，访客登记页据此手动选择归属。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 兜底：集合不存在时自动创建，避免漏执行 initDatabase 报 -502005
async function ensure(name) {
  try { await db.createCollection(name) } catch (e) {}
}

exports.main = async () => {
  try {
    await ensure('communities')
    await ensure('gates')

    const [cRes, gRes] = await Promise.all([
      db.collection('communities').orderBy('createdAt', 'asc').limit(100).get(),
      db.collection('gates').orderBy('createdAt', 'asc').limit(500).get()
    ])

    const communities = cRes.data.map(c => ({ id: c._id, name: c.name }))
    const communityNameMap = {}
    communities.forEach(c => { communityNameMap[c.id] = c.name })
    const gates = gRes.data.map(g => ({
      id: g._id,
      name: g.name,
      communityId: g.communityId,
      communityName: communityNameMap[g.communityId] || ''
    }))

    return { ok: true, data: { communities, gates } }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '加载位置信息失败' }
  }
}
