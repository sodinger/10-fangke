// packageManage/pages/guard-manage/guard-manage.js —— 门卫管理（列表/工作量/新增编辑/审核记录追溯）
const { call } = require('../../../utils/cloud')
const { getProfile } = require('../../../utils/auth')

function fmtTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const p = n => (n < 10 ? '0' : '') + n
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

Page({
  data: {
    role: 'visitor',
    selfOpenid: '',
    guards: [],
    loading: true,

    // 门口候选（供弹窗勾选）
    gates: [],
    gateNames: {},

    // 编辑弹窗
    showEditor: false,
    editorTitle: '',
    editOpenid: '',
    editNickname: '',
    editGateSelected: {},

    // 审核记录弹窗
    showHistory: false,
    historyTitle: '',
    historyLoading: false,
    historyRecords: []
  },

  async onShow() {
    const p = getProfile()
    this.setData({ role: p ? p.role : 'visitor' })
    if (p && p.role === 'admin') {
      await Promise.all([this.loadGates(), this.loadGuards()])
    }
  },

  async loadGates() {
    try {
      const res = await call('gateManage', { action: 'list' }, { silent: true })
      const gateNames = {}
      res.gates.forEach(g => { gateNames[g._id] = `【${g.communityName || '未分组'}】${g.name}` })
      this.setData({ gates: res.gates, gateNames })
    } catch (e) {
      // 门口列表加载失败不阻塞
    }
  },

  async loadGuards() {
    this.setData({ loading: true })
    try {
      const res = await call('guardManage', { action: 'list' }, { silent: true })
      this.setData({ guards: res.guards || [], selfOpenid: res.isSelf || '', loading: false })
    } catch (e) {
      this.setData({ loading: false })
      wx.showToast({ title: e.message || '列表加载失败', icon: 'none' })
    }
  },

  onField(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value })
  },

  toggleGate(e) {
    const id = e.currentTarget.dataset.id
    const sel = Object.assign({}, this.data.editGateSelected)
    if (sel[id]) delete sel[id]
    else sel[id] = true
    this.setData({ editGateSelected: sel })
  },

  openCreate() {
    this.setData({
      showEditor: true,
      editorTitle: '新增门卫',
      editOpenid: '',
      editNickname: '',
      editGateSelected: {}
    })
  },

  openEdit(e) {
    const id = e.currentTarget.dataset.id
    const g = this.data.guards.find(x => x.openid === id)
    if (!g) return
    const sel = {}
    ;(g.managedGateIds || []).forEach(gid => { sel[gid] = true })
    this.setData({
      showEditor: true,
      editorTitle: '编辑门卫',
      editOpenid: g.openid,
      editNickname: g.nickname,
      editGateSelected: sel
    })
  },

  closeEditor() {
    this.setData({ showEditor: false })
  },

  closeHistory() {
    this.setData({ showHistory: false })
  },

  noop() {},

  async saveGuard() {
    const d = this.data
    if (!d.editOpenid.trim()) return wx.showToast({ title: '请输入门卫 openid', icon: 'none' })
    try {
      await call('guardManage', {
        action: 'save',
        targetOpenid: d.editOpenid.trim(),
        nickname: d.editNickname.trim(),
        gateIds: Object.keys(d.editGateSelected)
      })
      wx.showToast({ title: '保存成功' })
      this.setData({ showEditor: false })
      await this.loadGuards()
    } catch (e) {
      wx.showToast({ title: e.message || '保存失败', icon: 'none' })
    }
  },

  removeGuard() {
    const d = this.data
    if (!d.editOpenid) return
    wx.showModal({
      title: '确认移除',
      content: `将「${d.editNickname || d.editOpenid}」移出门卫？移除后变为普通访客，不再有审核权限。`,
      success: async (r) => {
        if (!r.confirm) return
        try {
          await call('guardManage', { action: 'delete', targetOpenid: d.editOpenid })
          wx.showToast({ title: '已移除' })
          this.setData({ showEditor: false })
          await this.loadGuards()
        } catch (err) {
          wx.showToast({ title: err.message || '移除失败', icon: 'none' })
        }
      }
    })
  },

  async viewHistory(e) {
    const id = e.currentTarget.dataset.id
    const g = this.data.guards.find(x => x.openid === id)
    this.setData({
      showHistory: true,
      historyTitle: `${g ? (g.nickname || '门卫') : '门卫'}的审核记录`,
      historyLoading: true,
      historyRecords: []
    })
    try {
      const res = await call('guardManage', { action: 'history', targetOpenid: id }, { silent: true })
      const records = (res.records || []).map(r => Object.assign({}, r, { timeText: fmtTime(r.reviewedAt) }))
      this.setData({ historyRecords: records, historyLoading: false })
    } catch (err) {
      this.setData({ historyLoading: false })
      wx.showToast({ title: err.message || '加载失败', icon: 'none' })
    }
  }
})
