// packageManage/pages/role-manage/role-manage.js —— 工作人员管理（管理员/门卫）+ 首次申领管理员
const { call } = require('../../../utils/cloud')
const { getProfile, refreshProfile } = require('../../../utils/auth')

Page({
  data: {
    role: 'visitor',
    selfOpenid: '',
    key: '',

    // 门口候选（供弹窗勾选）
    gates: [],
    gateNames: {},

    // 工作人员列表
    staff: [],
    loading: true,

    // 编辑弹窗
    showEditor: false,
    editorTitle: '',
    editOpenid: '',      // 编辑时目标 openid；新增时为空
    editNickname: '',
    editRole: 'guard',
    editGateSelected: {}, // { gateId: true }
    isSelf: false
  },

  async onShow() {
    const p = getProfile()
    this.setData({ role: p ? p.role : 'visitor' })
    if (p && p.role === 'admin') {
      await Promise.all([this.loadGates(), this.loadStaff()])
    }
  },

  // 加载门口候选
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

  // 加载工作人员列表
  async loadStaff() {
    this.setData({ loading: true })
    try {
      const res = await call('staffManage', { action: 'list' }, { silent: true })
      this.setData({ staff: res.staff || [], selfOpenid: res.isSelf || '', loading: false })
    } catch (e) {
      this.setData({ loading: false })
      wx.showToast({ title: e.message || '列表加载失败', icon: 'none' })
    }
  },

  onField(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value })
  },

  onRoleChange(e) {
    const roles = ['guard', 'admin']
    this.setData({ editRole: roles[Number(e.detail.value)] || 'guard' })
  },

  toggleGate(e) {
    const id = e.currentTarget.dataset.id
    const sel = Object.assign({}, this.data.editGateSelected)
    if (sel[id]) delete sel[id]
    else sel[id] = true
    this.setData({ editGateSelected: sel })
  },

  // 新增：打开空弹窗
  openCreate() {
    this.setData({
      showEditor: true,
      editorTitle: '新增工作人员',
      editOpenid: '',
      editNickname: '',
      editRole: 'guard',
      editGateSelected: {},
      isSelf: false
    })
  },

  // 编辑：从列表项带入（列表已含 managedGateIds，无需再查云函数）
  openEdit(e) {
    const id = e.currentTarget.dataset.id
    const s = this.data.staff.find(x => x.openid === id)
    if (!s) return
    const sel = {}
    ;(s.managedGateIds || []).forEach(gid => { sel[gid] = true })
    this.setData({
      showEditor: true,
      editorTitle: '编辑工作人员',
      editOpenid: s.openid,
      editNickname: s.nickname,
      editRole: s.role,
      editGateSelected: sel,
      isSelf: s.openid === this.data.selfOpenid
    })
  },

  closeEditor() {
    this.setData({ showEditor: false })
  },

  // 弹窗内容区阻止冒泡（空方法）
  noop() {},

  // 保存（新增或编辑）
  async saveStaff() {
    const d = this.data
    if (!d.editOpenid.trim()) return wx.showToast({ title: '请输入 openid', icon: 'none' })
    try {
      await call('staffManage', {
        action: 'save',
        targetOpenid: d.editOpenid.trim(),
        role: d.editRole,
        nickname: d.editNickname.trim(),
        gateIds: Object.keys(d.editGateSelected)
      })
      wx.showToast({ title: '保存成功' })
      this.setData({ showEditor: false })
      await this.loadStaff()
    } catch (e) {
      wx.showToast({ title: e.message || '保存失败', icon: 'none' })
    }
  },

  // 删除角色
  async removeStaff() {
    const d = this.data
    if (!d.editOpenid) return
    if (d.isSelf) return wx.showToast({ title: '不能删除自己', icon: 'none' })
    wx.showModal({
      title: '确认移除',
      content: `将「${d.editNickname || d.editOpenid}」移出工作人员？移除后变为普通访客，不再有审核权限。`,
      success: async (r) => {
        if (!r.confirm) return
        try {
          await call('staffManage', { action: 'delete', targetOpenid: d.editOpenid })
          wx.showToast({ title: '已移除' })
          this.setData({ showEditor: false })
          await this.loadStaff()
        } catch (err) {
          wx.showToast({ title: err.message || '移除失败', icon: 'none' })
        }
      }
    })
  },

  // 首次申领管理员
  async claim() {
    const d = this.data
    if (!d.key.trim()) {
      return wx.showToast({ title: '请输入申领口令', icon: 'none' })
    }
    try {
      await call('claimAdmin', { key: d.key.trim() })
      await refreshProfile()
      this.setData({ role: 'admin', key: '' })
      await Promise.all([this.loadGates(), this.loadStaff()])
      wx.showToast({ title: '已成为管理员' })
    } catch (e) {
      wx.showToast({ title: e.message || '申领失败', icon: 'none' })
    }
  }
})
