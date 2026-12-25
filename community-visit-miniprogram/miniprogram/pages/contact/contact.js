// pages/contact/contact.js —— 联系我们（展示云端全部联系信息，本地配置兜底）
const { call } = require('../../utils/cloud')
const fallback = require('../../config/contact')
const { callPhone: callPhoneWithFallback } = require('../../utils/phone')

const CACHE_KEY = 'contact_config'

Page({
  data: {
    contacts: [],
    loading: true
  },

  onShow() {
    this.load()
  },

  async load() {
    try {
      const res = await call('configManage', { action: 'get' }, { silent: true })
      let contacts
      if (res && res.initialized) {
        // 云端已初始化：按实际记录展示（管理员删空时显示「暂无联系信息」）
        contacts = Array.isArray(res.contacts) ? res.contacts : []
      } else {
        // 云端尚未初始化：用本地兜底配置展示一条
        contacts = [Object.assign({ _id: 'local_fallback' }, fallback)]
      }
      this.setData({ contacts, loading: false })
      wx.setStorageSync(CACHE_KEY, contacts)
    } catch (e) {
      // 网络/云函数异常：优先用上次缓存，再退到本地配置
      const cached = wx.getStorageSync(CACHE_KEY)
      const contacts = (Array.isArray(cached) && cached.length)
        ? cached
        : [Object.assign({ _id: 'local_fallback' }, fallback)]
      this.setData({ contacts, loading: false })
    }
  },

  callPhone(e) {
    callPhoneWithFallback(e.currentTarget.dataset.phone)
  },

  copyWechat(e) {
    const wechat = (e.currentTarget.dataset.wechat || '').trim()
    if (!wechat) return wx.showToast({ title: '暂未配置微信号', icon: 'none' })
    wx.setClipboardData({
      data: wechat,
      success: () => wx.showToast({ title: '已复制微信号' })
    })
  },

  goHome() {
    wx.navigateBack({
      delta: 1,
      fail: () => wx.reLaunch({ url: '/pages/index/index' })
    })
  }
})
