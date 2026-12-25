// packageManage/pages/review/review.js —— 门卫审核
const { call } = require('../../../utils/cloud')

Page({
  data: {
    records: [],
    loading: true
  },

  onShow() {
    this.load()
  },

  onPullDownRefresh() {
    this.load(() => wx.stopPullDownRefresh())
  },

  async load(done) {
    try {
      const res = await call('getRecords', { status: 'pending' }, { silent: true })
      this.setData({ records: res.records, loading: false })
    } catch (e) {
      wx.showToast({ title: e.message || '加载失败', icon: 'none' })
      this.setData({ loading: false })
    } finally {
      if (done) done()
    }
  },

  review(e) {
    const id = e.currentTarget.dataset.id
    const decision = e.currentTarget.dataset.decision
    const title = decision === 'approved' ? '通过审核' : '不通过'
    wx.showModal({
      title,
      content: decision === 'rejected' ? '请填写不通过原因（选填）：' : '确认通过该访客的登记？',
      editable: decision === 'rejected',
      placeholderText: '如：访问时段不在开放时间内',
      success: async (r) => {
        if (!r.confirm) return
        try {
          await call('reviewRecord', {
            recordId: id,
            decision,
            note: decision === 'rejected' ? (r.content || '') : ''
          })
          wx.showToast({ title: '已提交' })
          this.load()
        } catch (err) {
          wx.showToast({ title: err.message || '操作失败', icon: 'none' })
        }
      }
    })
  }
})
