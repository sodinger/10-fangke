// pages/submit-form/submit-form.js —— 访客登记表单
const { call } = require('../../utils/cloud')
const { formatDateTime, nowRounded, plusHours } = require('../../utils/datetime')

Page({
  data: {
    recordId: '',
    isEdit: false,
    // 小区 / 门口选择
    communities: [],       // [{id, name}]
    communityIndex: -1,
    communityId: '',
    communityName: '',
    gates: [],             // 当前小区下的门口 [{id, name}]
    allGates: [],          // 全部门口（含 communityId）
    gateIndex: -1,
    gateId: '',
    gateName: '',
    // 访客信息
    plateNo: '',
    name: '',
    phone: '',
    reason: '',
    visitDate: '',       // 访问日期，默认当天（开始与结束共用同一天）
    startTime: '',
    endTime: '',
    submitting: false
  },

  async onLoad(options) {
    const start = nowRounded()
    const end = new Date(plusHours(formatDateTime(start), 2).replace(/-/g, '/'))

    // 不跨天：日期固定为当天，结束时间只允许在当天内。
    // 若默认结束时间跨到了次日（如 23:00 开始），收敛为当天 23:59。
    const today = this.toDateStr(start)
    const endOrToday = this.toDateStr(end) === today ? this.toTimeStr(end) : '23:59'

    this.setData({
      visitDate: today,
      startTime: this.toTimeStr(start),
      endTime: endOrToday
    })

    await this.loadLocations()

    // 扫码带入门口（g_xxx）或小区（c_xxx）→ 自动定位
    const gateId = getApp().globalData.gateId || options.gateId || ''
    const communityId = getApp().globalData.communityId || options.communityId || ''
    if (gateId) {
      this.applyGate(gateId)
    } else if (communityId) {
      this.applyCommunity(communityId)
    }

    // 编辑模式：从我的记录带入（驳回/待审核可改）
    if (options.recordId) {
      await this.loadRecord(options.recordId)
    }
  },

  // 加载小区 + 门口列表
  async loadLocations() {
    try {
      const res = await call('getLocationOptions', {}, { silent: true })
      this.setData({
        communities: res.communities || [],
        allGates: res.gates || []
      })
      // 若已有选中小区，刷新其门口列表
      if (this.data.communityId) {
        this.rebuildGates(this.data.communityId)
      }
    } catch (e) {
      wx.showToast({ title: e.message || '位置信息加载失败', icon: 'none' })
    }
  },

  // 按门口ID定位小区+门口（扫码场景）
  applyGate(gateId) {
    const gate = this.data.allGates.find(g => g.id === gateId)
    if (!gate) {
      wx.showToast({ title: '门口不存在或已删除', icon: 'none' })
      return
    }
    const cIdx = this.data.communities.findIndex(c => c.id === gate.communityId)
    this.setData({ communityIndex: cIdx }, () => {
      this.rebuildGates(gate.communityId)
      const gIdx = this.data.gates.findIndex(g => g.id === gateId)
      this.setData({
        gateIndex: gIdx,
        gateId: gate.id,
        gateName: gate.name,
        communityId: gate.communityId,
        communityName: cIdx >= 0 ? this.data.communities[cIdx].name : ''
      })
    })
  },

  // 按小区ID定位（小区码场景）
  applyCommunity(communityId) {
    const cIdx = this.data.communities.findIndex(c => c.id === communityId)
    if (cIdx < 0) return
    this.setData({ communityIndex: cIdx }, () => {
      this.rebuildGates(communityId)
    })
  },

  // 根据小区ID重建该小区的门口列表
  rebuildGates(communityId) {
    const gates = this.data.allGates.filter(g => g.communityId === communityId)
    this.setData({ gates, gateIndex: -1 })
  },

  onCommunityChange(e) {
    const idx = Number(e.detail.value)
    const c = this.data.communities[idx]
    if (!c) return
    this.setData({ communityIndex: idx, communityId: c.id, communityName: c.name }, () => {
      this.rebuildGates(c.id)
      // 切换小区后门口清空，需重新选择
      this.setData({ gateId: '', gateName: '', gateIndex: -1 })
    })
  },

  onGateChange(e) {
    const idx = Number(e.detail.value)
    const g = this.data.gates[idx]
    if (!g) return
    this.setData({ gateIndex: idx, gateId: g.id, gateName: g.name })
  },

  async loadRecord(recordId) {
    try {
      const res = await call('getRecords', { status: '' }, { silent: true })
      const rec = res.records.find(r => r._id === recordId)
      if (!rec) {
        wx.showToast({ title: '记录不存在', icon: 'none' })
        return
      }
      if (!['pending', 'rejected'].includes(rec.status)) {
        wx.showToast({ title: '已通过的登记不可修改', icon: 'none' })
        return
      }
      const communityId = rec.communityId || ''
      const gateId = rec.gateId || ''
      this.setData({
        recordId: rec._id,
        isEdit: true,
        communityId,
        communityName: rec.communityName || '',
        gateId,
        gateName: rec.gateName || '',
        plateNo: rec.plateNo || '',
        name: rec.name,
        phone: rec.phone,
        reason: rec.reason,
        visitDate: rec.visitStart.slice(0, 10),
        startTime: rec.visitStart.slice(11, 16),
        endTime: rec.visitEnd.slice(11, 16)
      }, () => {
        // 定位小区/门口 picker
        const cIdx = this.data.communities.findIndex(c => c.id === communityId)
        if (cIdx >= 0) {
          this.setData({ communityIndex: cIdx }, () => {
            this.rebuildGates(communityId)
            const gIdx = this.data.gates.findIndex(g => g.id === gateId)
            if (gIdx >= 0) this.setData({ gateIndex: gIdx })
          })
        }
      })
    } catch (e) {
      wx.showToast({ title: e.message || '加载失败', icon: 'none' })
    }
  },

  toDateStr(d) {
    const p = n => (n < 10 ? '0' + n : '' + n)
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  },
  toTimeStr(d) {
    const p = n => (n < 10 ? '0' + n : '' + n)
    return `${p(d.getHours())}:${p(d.getMinutes())}`
  },

  onField(e) {
    const key = e.currentTarget.dataset.key
    this.setData({ [key]: e.detail.value })
  },

  onStartTime(e) { this.setData({ startTime: e.detail.value }) },
  onEndTime(e) { this.setData({ endTime: e.detail.value }) },

  async submit() {
    if (this.data.submitting) return
    const d = this.data

    if (!d.communityId) return wx.showToast({ title: '请选择小区', icon: 'none' })
    if (!d.gateId) return wx.showToast({ title: '请选择门口', icon: 'none' })
    if (!d.name.trim()) return wx.showToast({ title: '请填写访客姓名', icon: 'none' })
    if (!/^1\d{10}$/.test(d.phone)) return wx.showToast({ title: '请填写正确的手机号', icon: 'none' })
    if (!d.reason.trim()) return wx.showToast({ title: '请填写出入事由', icon: 'none' })
    if (d.endTime < d.startTime) return wx.showToast({ title: '结束时间不得早于开始时间', icon: 'none' })

    const payload = {
      action: d.isEdit ? 'update' : 'create',
      recordId: d.recordId,
      communityId: d.communityId,
      gateId: d.gateId,
      gateName: d.gateName,
      plateNo: d.plateNo,
      name: d.name.trim(),
      phone: d.phone.trim(),
      reason: d.reason.trim(),
      visitStart: `${d.visitDate} ${d.startTime}`,
      visitEnd: `${d.visitDate} ${d.endTime}`
    }

    this.setData({ submitting: true })
    try {
      const res = await call('submitRecord', payload)
      wx.redirectTo({
        url: `/pages/submit-result/submit-result?recordId=${res.recordId}&status=${res.status}`
      })
    } catch (e) {
      wx.showToast({ title: e.message || '提交失败', icon: 'none' })
      this.setData({ submitting: false })
    }
  }
})
