// pages/record-list/record-list.js —— 记录列表
const { call } = require('../../utils/cloud')
const { getProfile, isStaff, isAdmin } = require('../../utils/auth')
const { callPhone: callPhoneWithFallback } = require('../../utils/phone')

Page({
  data: {
    records: [],
    isStaff: false,
    isAdmin: false,
    loading: true
  },

  onShow() {
    const p = getProfile()
    this.setData({ isStaff: isStaff(p), isAdmin: isAdmin(p) })
    this.load()
  },

  onPullDownRefresh() {
    this.load(() => wx.stopPullDownRefresh())
  },

  async load(done) {
    try {
      const res = await call('getRecords', { status: '' }, { silent: true })
      this.setData({ records: res.records, loading: false })
    } catch (e) {
      wx.showToast({ title: e.message || '加载失败', icon: 'none' })
      this.setData({ loading: false })
    } finally {
      if (done) done()
    }
  },

  callPhone(e) {
    callPhoneWithFallback(e.currentTarget.dataset.phone)
  },

  editRecord(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/submit-form/submit-form?recordId=${id}` })
  },

  deleteRecord(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '确认删除',
      content: '删除后不可恢复',
      success: async (r) => {
        if (!r.confirm) return
        try {
          await call('deleteRecord', { recordId: id })
          wx.showToast({ title: '已删除' })
          this.load()
        } catch (err) {
          wx.showToast({ title: err.message || '删除失败', icon: 'none' })
        }
      }
    })
  },

  statusText(s) {
    return { pending: '待审核', approved: '已通过', rejected: '未通过' }[s] || s
  }
})
