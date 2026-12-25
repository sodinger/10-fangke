// 小区管理（管理员）
const { call } = require('../../../utils/cloud')

Page({
  data: {
    list: [],
    loading: true,
    editing: false,
    editId: '',
    name: '',
    address: ''
  },

  async onShow() {
    await this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const res = await call('communityManage', { action: 'list' }, { silent: true })
      this.setData({ list: res.communities, loading: false })
    } catch (e) {
      this.setData({ loading: false })
      wx.showToast({ title: e.message || '加载失败', icon: 'none' })
    }
  },

  onField(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value })
  },

  edit(e) {
    const d = e.currentTarget.dataset
    this.setData({
      editing: true,
      editId: d.id,
      name: d.name,
      address: d.address || ''
    })
  },

  reset() {
    this.setData({ editing: false, editId: '', name: '', address: '' })
  },

  async save() {
    const d = this.data
    if (!d.name.trim()) return wx.showToast({ title: '请填写小区名称', icon: 'none' })
    try {
      if (d.editing) {
        await call('communityManage', { action: 'update', communityId: d.editId, name: d.name.trim(), address: d.address.trim() })
      } else {
        await call('communityManage', { action: 'add', name: d.name.trim(), address: d.address.trim() })
      }
      wx.showToast({ title: '保存成功' })
      this.reset()
      await this.load()
    } catch (e) {
      wx.showToast({ title: e.message || '保存失败', icon: 'none' })
    }
  },

  async remove(e) {
    const id = e.currentTarget.dataset.id
    const name = e.currentTarget.dataset.name
    wx.showModal({
      title: '确认删除',
      content: `删除小区「${name}」？该小区下不能有门口。`,
      success: async (r) => {
        if (!r.confirm) return
        try {
          await call('communityManage', { action: 'delete', communityId: id })
          wx.showToast({ title: '已删除' })
          await this.load()
        } catch (err) {
          wx.showToast({ title: err.message || '删除失败', icon: 'none' })
        }
      }
    })
  },

  goGates(e) {
    wx.navigateTo({ url: `/packageManage/pages/gate-manage/gate-manage?communityId=${e.currentTarget.dataset.id}&communityName=${encodeURIComponent(e.currentTarget.dataset.name)}` })
  }
})
