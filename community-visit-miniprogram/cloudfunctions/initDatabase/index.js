// 云函数 initDatabase —— 初始化集合与示例数据（部署后手动执行一次）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const COLLECTIONS = ['entry_records', 'app_roles', 'app_users', 'communities', 'gates', 'app_config']

exports.main = async () => {
  const result = []
  for (const name of COLLECTIONS) {
    try {
      await db.createCollection(name)
      result.push({ name, status: 'created' })
    } catch (e) {
      // -501001 / already exists 都视为幂等成功
      result.push({ name, status: 'exists-or-error', msg: e.message })
    }
  }

  // 初始化一个示例小区（若不存在）
  try {
    const c = await db.collection('communities').where({ _id: 'default' }).limit(1).get()
    if (!c.data.length) {
      await db.collection('communities').add({
        data: { _id: 'default', name: '示例小区', address: '', createdAt: Date.now() }
      })
    }
  } catch (e) {}

  return { ok: true, data: { result, note: '请到云开发控制台把六个集合权限设为「无权限」（即仅云函数可读写，云函数不受集合权限限制）。gates 用于门口管理，app_config 用于联系信息配置。' } }
}
