// app.js
// 使用前请把 ENV 改成你自己的云开发环境 ID（云开发控制台 > 设置 > 环境 ID）
const ENV = '改成你自己的云开发环境 ID'

App({
  globalData: {
    env: ENV,
    // 扫码进入时携带的小区标识，格式为 c_<communityId>
    scene: '',
    communityId: '',
    // 门口码携带的门口ID，格式为 g_<gateId>
    gateId: '',
    // 当前登录者身份，由 utils/auth.refreshProfile 填充
    profile: null
  },

  onLaunch(options) {
    if (!wx.cloud) {
      wx.showModal({
        title: '基础库版本过低',
        content: '请使用 2.2.3 及以上版本的基础库以使用云开发能力',
        showCancel: false
      })
      return
    }

    wx.cloud.init({
      env: ENV,
      traceUser: true
    })

    // 解析小程序码 scene（门口二维码）
    this.parseScene(options)
  },

  onShow(options) {
    // 从后台被扫码唤起时，onLaunch 不一定执行，这里兜底解析
    if (options && options.scene) {
      this.parseScene(options)
    }
  },

  parseScene(options) {
    if (!options) return
    let scene = options.scene || ''
    // 小程序码通过 path 携带时，scene 也可能在 query 中
    if (!scene && options.query && options.query.scene) {
      scene = options.query.scene
    }
    if (!scene) return

    try {
      scene = decodeURIComponent(scene)
    } catch (e) {}

    this.globalData.scene = scene
    if (scene.indexOf('c_') === 0) {
      this.globalData.communityId = scene.slice(2)
    } else if (scene.indexOf('g_') === 0) {
      // 门口码：携带门口ID，登记页据此带出小区+门口
      this.globalData.gateId = scene.slice(2)
    }
  }
})
