// 通行看板（管理员全部 / 门卫负责门口）
const { call } = require('../../../utils/cloud')
const { getProfile } = require('../../../utils/auth')

Page({
  data: {
    isAdmin: false,
    gates: [],
    totalToday: 0,
    loading: true
  },

  async onShow() {
    const p = getProfile()
    this.setData({ isAdmin: p && p.role === 'admin' })
    await this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const res = await call('gateStats', {}, { silent: true })
      this.setData({ gates: res.gates, totalToday: res.totalToday, loading: false })
    } catch (e) {
      this.setData({ loading: false })
      wx.showToast({ title: e.message || '加载失败', icon: 'none' })
    }
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh())
  }
})
