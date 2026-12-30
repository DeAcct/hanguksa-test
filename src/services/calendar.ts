import { day, shift, DAY } from './time'
import { requireCurrent, type Settings } from '../types/domain'

const stamp = (ms: number) =>
  new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z/, 'Z')
const escapeText = (text: string) =>
  text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&')
export function calendar(s: Settings, end: string, now = Date.now()) {
  const start = day(now)
  const days = (Date.parse(end) - Date.parse(start)) / DAY
  requireCurrent(
    Number.isInteger(days) && days >= 0 && days <= 3650,
    '오늘부터 10년 이내의 종료일을 선택하세요.',
  )
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Recall//Study//KO',
    'CALSCALE:GREGORIAN',
  ]
  for (let i = 0; i <= days; i++) {
    const date = shift(start, i)
    const at = Date.parse(date + 'T' + s.reminderTime)
    const title = escapeText('Recall 복습')
    lines.push(
      'BEGIN:VEVENT',
      'UID:review-' + date + '@recall.local',
      'DTSTAMP:' + stamp(now),
      'DTSTART:' + stamp(at),
      'DTEND:' + stamp(at + 900000),
      'SUMMARY:' + title,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:PT0S',
      'DESCRIPTION:' + title,
      'END:VALARM',
      'END:VEVENT',
    )
  }
  return [...lines, 'END:VCALENDAR', ''].join('\r\n')
}
