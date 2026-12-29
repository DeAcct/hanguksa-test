const formatters = new Map<string, Intl.DateTimeFormat>()
export const DAY = 86400000
export function localTime(at: number, timeZone: string) {
  if (!formatters.has(timeZone))
    formatters.set(
      timeZone,
      new Intl.DateTimeFormat('sv-SE', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }),
    )
  return formatters.get(timeZone)!.format(at)
}
export const day = (at: number, zone: string) => localTime(at, zone).slice(0, 10)
export const shift = (date: string, n: number) =>
  new Date(Date.parse(date) + DAY * n).toISOString().slice(0, 10)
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
