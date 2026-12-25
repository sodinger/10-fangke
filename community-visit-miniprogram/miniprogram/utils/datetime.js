// utils/datetime.js —— 访问时间段处理
const pad = (n) => (n < 10 ? '0' + n : '' + n)

function formatDateTime(date) {
  const d = date instanceof Date ? date : new Date(date)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 取当前整点，作为默认开始时间
function nowRounded() {
  const d = new Date()
  d.setSeconds(0, 0)
  return d
}

function plusHours(dateStr, hours) {
  const d = new Date(dateStr.replace(/-/g, '/'))
  d.setHours(d.getHours() + hours)
  return formatDateTime(d)
}

module.exports = { formatDateTime, nowRounded, plusHours }
