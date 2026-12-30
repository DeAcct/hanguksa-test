export const DAY = 86400000
const pad = (value: number) => String(value).padStart(2, '0')
function localDate(date: Date) {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-')
}
export const day = (at: number) => localDate(new Date(at))
export function localTime(at: number) {
  const date = new Date(at)
  return localDate(date) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
}
export const shift = (date: string, n: number) =>
  new Date(Date.parse(date) + DAY * n).toISOString().slice(0, 10)
export function monthStart(date: string, delta = 0) {
  const first = new Date(date.slice(0, 7) + '-01')
  first.setUTCMonth(first.getUTCMonth() + delta)
  if (first.getUTCFullYear() < 1) return '0001-01-01'
  if (first.getUTCFullYear() > 9999) return '9999-12-01'
  return first.toISOString().slice(0, 10)
}
export function monthDates(start: string) {
  const end = new Date(start)
  end.setUTCMonth(end.getUTCMonth() + 1, 0)
  return Array.from({ length: end.getUTCDate() }, (_, i) => shift(start, i))
}
export const countdown = (exam: string, today: string) =>
  Math.round((Date.parse(exam) - Date.parse(today)) / DAY)
export const dDay = (days: number) =>
  days === 0 ? 'D-Day' : days > 0 ? 'D-' + days : 'D+' + Math.abs(days)
export function interval(ms: number) {
  const seconds = Math.round(ms / 1000)
  if (seconds >= 86400) return Math.round(seconds / 86400) + '일'
  if (seconds >= 3600) return Math.round(seconds / 3600) + '시간'
  return (
    (seconds >= 60 ? Math.floor(seconds / 60) + '분 ' : '') +
    (seconds % 60 ? (seconds % 60) + '초' : '')
  )
}

export function reviewTime(due: number, now: number) {
  const ms = due - now
  if (ms <= 0) return '지금'
  const minutes = Math.max(1, Math.round(ms / 60000))
  if (minutes < 60) return minutes + '분 뒤'
  const hours = Math.round(minutes / 60)
  if (hours < 24) return hours + '시간 뒤'
  const days = Math.round(ms / DAY)
  if (days === 7) return '일주일 뒤'
  return days % 7 === 0 ? days / 7 + '주 뒤' : days + '일 뒤'
}
