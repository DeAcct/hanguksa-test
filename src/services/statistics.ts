import type { Data } from '../db'
import { day, shift } from './time'
import { recall } from './scheduler'
export function statistics(data: Data, now: number) {
  const { reviews, cards } = data
  const valid = reviews.filter((r) => !r.revertedAt)
  const rated = valid.filter((r) => r.mode === 'review')
  const days = new Map<string, number>()
  const wrong = new Map<string, number>()
  let ms = 0,
    again = 0
  for (const r of rated) {
    const d = day(r.reviewedAt)
    days.set(d, (days.get(d) ?? 0) + 1)
    ms += r.responseTimeMs
    if (r.rating === 1) {
      again++
      wrong.set(r.cardId, (wrong.get(r.cardId) ?? 0) + 1)
    }
  }
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = shift(day(now), i - 6)
    return {
      date,
      count: days.get(date) ?? 0,
      weekday: '일월화수목금토'[new Date(date).getUTCDay()],
    }
  })
  const activity = new Map<string, number>()
  const seen = new Set<string>()
  for (const r of valid) {
    const date = day(r.reviewedAt)
    activity.set(date, (activity.get(date) ?? 0) + 1)
    seen.add(r.cardId)
  }
  const dates = [...activity.keys()].sort()
  let run = 0,
    longest = 0
  for (const [i, date] of dates.entries()) {
    run = dates[i - 1] === shift(date, -1) ? run + 1 : 1
    longest = Math.max(longest, run)
  }
  const today = day(now)
  const current = (dates.at(-1) ?? '') >= shift(today, -1) ? run : 0
  const byCategory = new Map<string, { count: number; learned: number }>()
  for (const c of cards) {
    if (c.archived || c.needsReview) continue
    const group = byCategory.get(c.category) ?? { count: 0, learned: 0 }
    group.count++
    if (seen.has(c.id) || c.fsrs.reps) group.learned++
    byCategory.set(c.category, group)
  }
  const studied = cards.filter((c) => c.fsrs.reps && !c.archived && !c.needsReview)
  return {
    activity,
    first: dates[0],
    studyDays: dates.length,
    current,
    longest,
    uniqueCards: seen.size,
    week,
    byCategory,
    reviewed: studied.length,
    total: rated.length,
    practice: valid.length - rated.length,
    accuracy: rated.length ? Math.round((100 * again) / rated.length) + '%' : '—',
    average: rated.length ? (ms / 1000 / rated.length).toFixed(1) + '초' : '—',
    repeated: cards.filter((c) => (wrong.get(c.id) ?? 0) > 1),
    retention: studied.length
      ? Math.round((studied.reduce((n, c) => n + recall(c, now), 0) * 100) / studied.length) + '%'
      : '—',
  }
}
