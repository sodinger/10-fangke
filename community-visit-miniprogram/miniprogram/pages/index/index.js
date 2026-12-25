// pages/index/index.js —— 首页（按角色显示入口）
const { call } = require('../../utils/cloud')
const { refreshProfile, getProfile, isStaff, isAdmin } = require('../../utils/auth')

Page({
  data: {
    profile: null,
    role: 'visitor',
    isStaff: false,
    isAdmin: false,
    loading: true,
    myGates: [],
    gatesLoaded: false
  },

  async onShow() {
    // 从门口二维码扫码进入：携带 c_<communityId> 时直接跳登记页
    const scene = getApp().globalData.scene || ''
    const communityId = getApp().globalData.communityId
    const gateId = getApp().globalData.gateId
    if (scene.indexOf('c_') === 0 || scene.indexOf('g_') === 0 || communityId || gateId) {
      getApp().globalData.scene = ''
      wx.navigateTo({ url: '/pages/submit-form/submit-form' })
      return
    }

    try {
      await refreshProfile()
      const p = getProfile()
      this.setData({
        profile: p,
        role: p.role,
        isStaff: isStaff(p),
        isAdmin: isAdmin(p),
        loading: false,
        myGates: [],
        gatesLoaded: false
      })
      // 门卫：展示其负责的小区门口（按【小区+门口】）
      if (p.role === 'guard') {
        await this.loadMyGates(p.managedGateIds || [])
      }
    } catch (e) {
      // 身份拉取失败不阻塞访客登记
      this.setData({ loading: false, gatesLoaded: true })
      wx.showToast({ title: '身份获取失败，可继续登记', icon: 'none' })
    }
  },

  async loadMyGates(gateIds) {
    if (!Array.isArray(gateIds) || gateIds.length === 0) {
      this.setData({ myGates: [], gatesLoaded: true })
      return
    }
    try {
      const res = await call('getLocationOptions', {}, { silent: true })
      const communities = (res && res.communities) || []
      const gates = (res && res.gates) || []
      const cName = {}
      communities.forEach(c => { cName[c.id] = c.name })
      const wanted = {}
      gateIds.forEach(id => { wanted[id] = true })

      const myGates = gates
        .filter(g => wanted[g.id])
        .map(g => {
          const communityName = cName[g.communityId] || ''
          return {
            gateId: g.id,
            gateName: g.name,
            communityId: g.communityId,
            communityName,
            label: `【${communityName || '未分组'}】${g.name}`
          }
        })
        .sort((a, b) => {
          if (a.communityName !== b.communityName) return a.communityName < b.communityName ? -1 : 1
          return a.gateName < b.gateName ? -1 : (a.gateName > b.gateName ? 1 : 0)
        })
      this.setData({ myGates, gatesLoaded: true })
    } catch (e) {
      // 门口列表加载失败不阻塞首页其他入口
      this.setData({ myGates: [], gatesLoaded: true })
    }
  },

  goRegister() {
    wx.navigateTo({ url: '/pages/submit-form/submit-form' })
  },

  goMyRecords() {
    wx.navigateTo({ url: '/pages/record-list/record-list' })
  },

  goReview() {
    wx.navigateTo({ url: '/packageManage/pages/review/review' })
  },

  goRoleManage() {
    wx.navigateTo({ url: '/packageManage/pages/role-manage/role-manage' })
  },

  goGuardManage() {
    wx.navigateTo({ url: '/packageManage/pages/guard-manage/guard-manage' })
  },

  goGateManage() {
    wx.navigateTo({ url: '/packageManage/pages/gate-manage/gate-manage' })
  },

  goCommunityManage() {
    wx.navigateTo({ url: '/packageManage/pages/community-manage/community-manage' })
  },

  goGateStats() {
    wx.navigateTo({ url: '/packageManage/pages/gate-stats/gate-stats' })
  },

  goContact() {
    wx.navigateTo({ url: '/pages/contact/contact' })
  },

  goContactConfig() {
    wx.navigateTo({ url: '/packageManage/pages/contact-config/contact-config' })
  },

  copyOpenid() {
    const p = getProfile()
    if (!p || !p.openid) return
    wx.setClipboardData({
      data: p.openid,
      success: () => wx.showToast({ title: '已复制 openid' })
    })
  },

  async generateEntryQr() {
    try {
      const res = await call('getPassQrcode', { type: 'entry', communityId: 'default' })
      wx.previewImage({ urls: [res.url] })
    } catch (e) {
      wx.showToast({ title: e.message || '生成失败', icon: 'none' })
    }
  }
})
