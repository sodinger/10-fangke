// utils/phone.js —— 拨打电话：失败时提示并提供可复制的兜底号码
// 调用须在 bindtap 等用户手势中执行，由用户确认后再拨出，不会自动拨号。

function callPhone(phone) {
  const num = (phone || '').trim()
  if (!num) {
    wx.showToast({ title: '暂无联系电话', icon: 'none' })
    return
  }

  wx.makePhoneCall({
    phoneNumber: num,
    fail: (err) => {
      // 用户主动取消拨号属于正常操作，不打扰
      if (err && /cancel/i.test(err.errMsg || '')) return
      wx.showModal({
        title: '无法唤起拨号',
        content: `请手动拨打 ${num}，或复制号码后拨号`,
        confirmText: '复制号码',
        cancelText: '知道了',
        success: (r) => {
          if (!r.confirm) return
          wx.setClipboardData({
            data: num,
            success: () => wx.showToast({ title: '号码已复制' })
          })
        }
      })
    }
  })
}

module.exports = { callPhone }
