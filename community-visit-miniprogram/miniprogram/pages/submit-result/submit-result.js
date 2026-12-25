// pages/submit-result/submit-result.js
Page({
  data: {
    recordId: '',
    status: 'pending'
  },
  onLoad(options) {
    this.setData({
      recordId: options.recordId || '',
      status: options.status || 'pending'
    })
  },
  goRecords() {
    wx.redirectTo({ url: '/pages/record-list/record-list' })
  },
  goContact() {
    wx.navigateTo({ url: '/pages/contact/contact' })
  },
  goHome() {
    wx.switchTab && wx.switchTab({ url: '/pages/index/index' })
  }
})
