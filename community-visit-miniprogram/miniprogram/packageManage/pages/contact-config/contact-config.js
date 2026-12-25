// 联系信息管理（管理员）—— 新增 / 编辑 / 删除，保存后访客端即时生效
const { call } = require('../../../utils/cloud')

const CACHE_KEY = 'contact_config'
const DEFAULT_SERVICE_TIME = '08:00-18:00'

Page({
  data: {
    list: [],
    loading: true,
    editing: false,
    editId: '',
    name: '',
    phone: '',
    wechat: '',
    serviceTime: DEFAULT_SERVICE_TIME,
    note: '',
    saving: false
  },

  onShow() {
    this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const res = await call('configManage', { action: 'get' }, { silent: true })
      const list = (res && res.initialized && Array.isArray(res.contacts)) ? res.contacts : []
      this.setData({ list, loading: false })
      wx.setStorageSync(CACHE_KEY, list)
    } catch (e) {
      const cached = wx.getStorageSync(CACHE_KEY)
      const list = Array.isArray(cached) ? cached : []
      this.setData({ list, loading: false })
      wx.showToast({ title: e.message || '加载失败', icon: 'none' })
    }
  },

  onField(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value })
  },

  edit(e) {
    const id = e.currentTarget.dataset.id
    const item = this.data.list.find(x => x._id === id)
    if (!item) return
    this.setData({
      editing: true,
      editId: id,
      name: item.name || '',
      phone: item.phone || '',
      wechat: item.wechat || '',
      serviceTime: item.serviceTime || DEFAULT_SERVICE_TIME,
      note: item.note || ''
    })
    wx.pageScrollTo({ scrollTop: 0, duration: 200 })
  },

  reset() {
    this.setData({
      editing: false,
      editId: '',
      name: '',
      phone: '',
      wechat: '',
      serviceTime: DEFAULT_SERVICE_TIME,
      note: ''
    })
  },

  async save() {
    const d = this.data
    if (d.saving) return
    if (!d.name.trim()) return wx.showToast({ title: '请填写联系人或单位名称', icon: 'none' })
    if (!d.phone.trim() && !d.wechat.trim()) {
      return wx.showToast({ title: '联系电话和微信号至少填写一项', icon: 'none' })
    }

    this.setData({ saving: true })
    try {
      const payload = {
        action: d.editing ? 'update' : 'add',
        name: d.name.trim(),
        phone: d.phone.trim(),
        wechat: d.wechat.trim(),
        serviceTime: d.serviceTime.trim(),
        note: d.note.trim()
      }
      if (d.editing) payload.contactId = d.editId
      await call('configManage', payload)
      wx.removeStorageSync(CACHE_KEY)
      wx.showToast({ title: d.editing ? '已修改，访客端同步更新' : '已添加，访客端同步更新' })
      this.reset()
      await this.load()
    } catch (e) {
      wx.showToast({ title: e.message || '保存失败', icon: 'none' })
    } finally {
      this.setData({ saving: false })
    }
  },

  remove(e) {
    const id = e.currentTarget.dataset.id
    const name = e.currentTarget.dataset.name
    wx.showModal({
      title: '确认删除',
      content: `删除联系信息「${name}」？删除后访客端「联系我们」将不再显示这条。`,
      success: async (r) => {
        if (!r.confirm) return
        try {
          await call('configManage', { action: 'delete', contactId: id })
          wx.removeStorageSync(CACHE_KEY)
          if (this.data.editId === id) this.reset()
          wx.showToast({ title: '已删除' })
          await this.load()
        } catch (err) {
          wx.showToast({ title: err.message || '删除失败', icon: 'none' })
        }
      }
    })
  }
})
