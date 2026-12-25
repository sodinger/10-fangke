// 云函数 configManage —— 联系信息管理（所有人可读，仅管理员可增删改）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const COLLECTION = 'app_config'
const DEFAULT_SERVICE_TIME = '08:00-18:00'

async function isAdmin(openid) {
  const r = await db.collection('app_roles').where({ _openid: openid, role: 'admin' }).limit(1).get()
  return r.data.length > 0
}

async function ensureCollection() {
  try {
    await db.createCollection(COLLECTION)
  } catch (e) {
    // 已存在视为成功
  }
}

function normalize(event) {
  return {
    name: (event.name || '').trim(),
    phone: (event.phone || '').trim(),
    wechat: (event.wechat || '').trim(),
    // 未传该字段时使用默认服务时间；显式传空字符串表示清空（不显示）
    serviceTime: event.serviceTime === undefined
      ? DEFAULT_SERVICE_TIME
      : String(event.serviceTime).trim(),
    note: (event.note || '').trim()
  }
}

function validate(data) {
  if (!data.name) return '请填写联系人或单位名称'
  if (!data.phone && !data.wechat) return '联系电话和微信号至少填写一项'
  return ''
}

async function listContacts() {
  try {
    const r = await db.collection(COLLECTION).limit(100).get()
    return {
      initialized: true,
      contacts: (r.data || []).sort((a, b) => {
        return (a.createdAt || a.updatedAt || 0) - (b.createdAt || b.updatedAt || 0)
      })
    }
  } catch (e) {
    // 集合不存在：区分「尚未初始化」与「已初始化但已删空」
    return { initialized: false, contacts: [] }
  }
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  const action = event.action || 'get'

  try {
    // 访客只读，无需 OPENID（控制台测试也可用）
    if (action === 'get' || action === 'list') {
      const r = await listContacts()
      return { ok: true, data: { contacts: r.contacts, initialized: r.initialized } }
    }

    // 以下写操作：服务端强隔离，前端不可绕过
    if (action === 'add' || action === 'update' || action === 'delete') {
      if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }
      if (!(await isAdmin(OPENID))) {
        return { ok: false, code: 'FORBIDDEN', msg: '只有管理员可以管理联系信息' }
      }
    }

    if (action === 'add') {
      const data = normalize(event)
      const err = validate(data)
      if (err) return { ok: false, code: 'INVALID', msg: err }

      await ensureCollection()
      const now = Date.now()
      const add = await db.collection(COLLECTION).add({
        data: Object.assign({}, data, { createdAt: now, updatedAt: now })
      })
      return { ok: true, data: { contactId: add._id, contact: Object.assign({ _id: add._id, createdAt: now, updatedAt: now }, data) } }
    }

    if (action === 'update') {
      if (!event.contactId) return { ok: false, code: 'INVALID', msg: '缺少联系信息编号' }
      const data = normalize(event)
      const err = validate(data)
      if (err) return { ok: false, code: 'INVALID', msg: err }

      const exists = await db.collection(COLLECTION).doc(event.contactId).get()
      if (!exists.data) return { ok: false, code: 'NOT_FOUND', msg: '联系信息不存在' }

      await db.collection(COLLECTION).doc(event.contactId).update({
        data: Object.assign({}, data, { updatedAt: Date.now() })
      })
      return { ok: true, data: { contact: Object.assign({ _id: event.contactId }, data) } }
    }

    if (action === 'delete') {
      if (!event.contactId) return { ok: false, code: 'INVALID', msg: '缺少联系信息编号' }
      await db.collection(COLLECTION).doc(event.contactId).remove()
      return { ok: true, data: {} }
    }

    return { ok: false, code: 'INVALID', msg: '未知操作' }
  } catch (e) {
    return { ok: false, code: 'DB_ERROR', msg: e.message || '操作失败' }
  }
}
