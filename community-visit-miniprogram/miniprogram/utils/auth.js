// utils/auth.js —— 身份与角色
// 微信云开发下，openid 由云函数从上下文注入，前端不可伪造。

const { call } = require('./cloud')

const ROLE = {
  VISITOR: 'visitor',
  GUARD: 'guard',
  ADMIN: 'admin'
}

// 拉取当前身份。访客免登录也能拿到 openid（云函数注入），
// 但若用户从未登录过，role 就是 visitor。
async function refreshProfile() {
  const profile = await call('login', {}, { silent: true })
  getApp().globalData.profile = profile
  wx.setStorageSync('profile', profile)
  return profile
}

function getProfile() {
  return getApp().globalData.profile || wx.getStorageSync('profile') || null
}

function isStaff(profile) {
  const p = profile || getProfile()
  return !!p && (p.role === ROLE.GUARD || p.role === ROLE.ADMIN)
}

function isAdmin(profile) {
  const p = profile || getProfile()
  return !!p && p.role === ROLE.ADMIN
}

module.exports = { ROLE, refreshProfile, getProfile, isStaff, isAdmin }
