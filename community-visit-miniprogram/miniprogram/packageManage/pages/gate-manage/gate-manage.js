// 门口管理（管理员）
const { call } = require('../../../utils/cloud')

Page({
  data: {
    communities: [],
    communityIndex: 0,
    communityId: '',
    communityName: '',
    list: [],
    hasDup: false,
    loading: true,
    editing: false,
    editId: '',
    name: '',
    note: '',
    qrUrl: ''
  },

  onLoad(options) {
    // 从「小区管理」跳转进来时带 communityId，用于定位默认小区
    this.initialCommunityId = options.communityId || ''
  },

  async onShow() {
    await this.loadCommunities()
  },

  // 加载小区列表，供选择；优先保持当前选择，其次用跳转带入的小区
  async loadCommunities() {
    try {
      const res = await call('communityManage', { action: 'list' }, { silent: true })
      const communities = res.communities || []
      let idx = communities.findIndex(c => c._id === this.data.communityId)
      if (idx < 0 && this.initialCommunityId) {
        idx = communities.findIndex(c => c._id === this.initialCommunityId)
      }
      if (idx < 0) idx = communities.length ? 0 : -1
      const c = communities[idx]
      this.setData({
        communities,
        communityIndex: idx,
        communityId: c ? c._id : '',
        communityName: c ? c.name : ''
      }, () => this.load())
    } catch (e) {
      this.setData({ loading: false })
      wx.showToast({ title: e.message || '加载小区失败', icon: 'none' })
    }
  },

  // 切换小区：重置表单并重新加载该小区门口
  onCommunityChange(e) {
    const idx = Number(e.detail.value)
    const c = this.data.communities[idx]
    this.reset()
    this.setData({
      communityIndex: idx,
      communityId: c ? c._id : '',
      communityName: c ? c.name : ''
    }, () => this.load())
  },

  async load() {
    this.setData({ loading: true })
    try {
      const res = await call('gateManage', { action: 'list', communityId: this.data.communityId }, { silent: true })
      // 标记同小区内的重名门口，便于识别与清理
      const nameCount = {}
      ;(res.gates || []).forEach(g => {
        const k = (g.name || '').trim()
        nameCount[k] = (nameCount[k] || 0) + 1
      })
      const list = (res.gates || []).map(g => Object.assign({}, g, {
        duplicated: nameCount[(g.name || '').trim()] > 1
      }))
      const hasDup = Object.keys(nameCount).some(k => nameCount[k] > 1)
      this.setData({ list, hasDup, loading: false })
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
    this.setData({ editing: true, editId: d.id, name: d.name, note: d.note || '' })
  },

  reset() {
    this.setData({ editing: false, editId: '', name: '', note: '' })
  },

  async save() {
    const d = this.data
    if (!d.communityId) return wx.showToast({ title: '请先选择小区', icon: 'none' })
    if (!d.name.trim()) return wx.showToast({ title: '请填写门口名称', icon: 'none' })
    // 本地先做同名校验（编辑时排除自身），与服务端双重保险
    const dup = d.list.some(g => g.name.trim() === d.name.trim() && !(d.editing && g._id === d.editId))
    if (dup) return wx.showToast({ title: '该小区下已存在同名门口', icon: 'none' })
    try {
      if (d.editing) {
        await call('gateManage', { action: 'update', gateId: d.editId, name: d.name.trim(), note: d.note.trim() })
      } else {
        await call('gateManage', { action: 'add', communityId: d.communityId, name: d.name.trim(), note: d.note.trim() })
      }
      wx.showToast({ title: '保存成功' })
      this.reset()
      await this.load()
    } catch (e) {
      wx.showToast({ title: e.message || '保存失败', icon: 'none' })
    }
  },

  // 合并当前小区的同名门口：保留最早一条，迁移记录与门卫分配后删除多余门口
  async dedupe() {
    wx.showModal({
      title: '合并重复门口',
      content: '将合并当前小区下同名的门口，保留最早创建的一条，并把登记记录、门卫负责门口自动迁移过去。是否继续？',
      success: async (r) => {
        if (!r.confirm) return
        try {
          const res = await call('gateManage', { action: 'dedupe', communityId: this.data.communityId })
          wx.showToast({ title: res.removedGates ? `已合并，移除 ${res.removedGates} 个重复门口` : '无重复门口' })
          await this.load()
        } catch (err) {
          wx.showToast({ title: err.message || '合并失败', icon: 'none' })
        }
      }
    })
  },

  async remove(e) {
    const id = e.currentTarget.dataset.id
    const name = e.currentTarget.dataset.name
    wx.showModal({
      title: '确认删除',
      content: `删除门口「${name}」？该门口会从门卫的负责列表中移除。`,
      success: async (r) => {
        if (!r.confirm) return
        try {
          await call('gateManage', { action: 'delete', gateId: id })
          wx.showToast({ title: '已删除' })
          await this.load()
        } catch (err) {
          wx.showToast({ title: err.message || '删除失败', icon: 'none' })
        }
      }
    })
  },

  // 生成门口码：个人主体会失败，降级显示门口编号
  async qrcode(e) {
    const id = e.currentTarget.dataset.id
    const name = e.currentTarget.dataset.name
    wx.showLoading({ title: '生成中', mask: true })
    try {
      const res = await call('gateManage', { action: 'qrcode', gateId: id }, { silent: true })
      wx.hideLoading()
      this.setData({ qrUrl: res.url })
      wx.previewImage({ urls: [res.url] })
    } catch (err) {
      wx.hideLoading()
      // 个人主体无法生成小程序码：降级提示 + 显示门口编号
      const isPersonal = /85412|not verified|personal/i.test(err.message || '')
      wx.showModal({
        title: isPersonal ? '需企业主体' : '生成失败',
        content: isPersonal
          ? `当前为个人主体，无法生成小程序码。门口「${name}」的编号为：\n\n${id}\n\n升级为企业主体后即可生成可张贴的门口码。`
          : (err.message || '生成失败'),
        showCancel: false
      })
    }
  }
})
