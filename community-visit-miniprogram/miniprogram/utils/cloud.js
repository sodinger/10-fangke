// utils/cloud.js —— 云函数统一封装
// 所有业务读写都走云函数，前端不直连数据库，保证身份与权限在服务端校验。

function call(name, data = {}, opts = {}) {
  const { silent = false } = opts
  if (!silent) {
    wx.showLoading({ title: '处理中', mask: true })
  }
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name,
      data,
      success(res) {
        const result = res.result || {}
        if (result.ok) {
          resolve(result.data)
        } else {
          const err = new Error(result.msg || '操作失败')
          err.code = result.code
          reject(err)
        }
      },
      fail(err) {
        reject(err)
      },
      complete() {
        if (!silent) wx.hideLoading()
      }
    })
  })
}

module.exports = { call }
