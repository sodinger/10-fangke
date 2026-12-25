// 云函数 getPassQrcode —— 生成两种小程序码
// type = 'entry'：门口登记码，scene = c_<communityId>，扫码直达登记页
// type = 'pass' ：审核通过后的通行码，scene = p_<recordId>，扫码查看登记详情
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) return { ok: false, code: 'NO_OPENID', msg: '无法获取用户身份' }

  const type = event.type === 'pass' ? 'pass' : 'entry'
  let scene, page

  try {
    if (type === 'entry') {
      // 门口码所有人可生成（用于张贴）
      const communityId = (event.communityId || 'default').slice(0, 20)
      scene = 'c_' + communityId
      page = 'pages/submit-form/submit-form'
    } else {
      // 通行码：本人或工作人员可生成
      if (!event.recordId) return { ok: false, code: 'INVALID', msg: '缺少记录编号' }
      const rec = await db.collection('entry_records').doc(event.recordId).get()
      if (!rec.data) return { ok: false, code: 'NOT_FOUND', msg: '记录不存在' }
      const roleRes = await db.collection('app_roles').where({ _openid: OPENID }).limit(1).get()
      const role = roleRes.data[0] && roleRes.data[0].role
      const isStaff = role === 'guard' || role === 'admin'
      if (rec.data.visitorId !== OPENID && !isStaff) {
        return { ok: false, code: 'FORBIDDEN', msg: '无权生成该通行码' }
      }
      if (rec.data.status !== 'approved') {
        return { ok: false, code: 'NOT_APPROVED', msg: '仅已通过的登记可生成通行码' }
      }
      scene = 'p_' + event.recordId
      page = 'pages/record-list/record-list'
    }

    const res = await cloud.openapi.wxacode.getUnlimited({
      scene: scene.slice(0, 32), // 小程序码 scene 最长 32 字符
      page,
      checkPath: false,
      width: 280
    })

    const upload = await cloud.uploadFile({
      cloudPath: `qrcodes/${type}_${Date.now()}_${Math.floor(Math.random() * 1000)}.png`,
      fileContent: res.buffer
    })

    const urlRes = await cloud.getTempFileURL({ fileList: [upload.fileID] })
    const fileUrl = urlRes.fileList && urlRes.fileList[0] && urlRes.fileList[0].tempFileURL

    return { ok: true, data: { fileID: upload.fileID, url: fileUrl, scene, type } }
  } catch (e) {
    return { ok: false, code: 'QR_ERROR', msg: e.message || '生成二维码失败' }
  }
}
