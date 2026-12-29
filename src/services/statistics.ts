import type { Data } from '../db'
import { day, shift } from './time'
import { recall } from './scheduler'
export function statistics(data: Data, now: number) {
  const { reviews, cards, settings: s, generationJobs } = data
  const valid = reviews.filter((r) => !r.revertedAt)
  const rated = valid.filter((r) => r.mode === 'review')
  const days = new Map<string, number>()
  const wrong = new Map<string, number>()
  let ms = 0,
    again = 0
  for (const r of rated) {
    const d = day(r.reviewedAt, s.timeZone)
    days.set(d, (days.get(d) ?? 0) + 1)
    ms += r.responseTimeMs
    if (r.rating === 1) {
      again++
      wrong.set(r.cardId, (wrong.get(r.cardId) ?? 0) + 1)
    }
  }
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = shift(day(now, s.timeZone), i - 6)
    return {
      date,
      count: days.get(date) ?? 0,
      weekday: '일월화수목금토'[new Date(date).getUTCDay()],
    }
  })
  const byCategory = new Map<string, number>()
  for (const c of cards) byCategory.set(c.category, (byCategory.get(c.category) ?? 0) + 1)
  const studied = cards.filter((c) => c.fsrs.reps && !c.archived && !c.needsReview)
  const sum = (
    field: 'attempts' | 'inputTokens' | 'outputTokens' | 'reasoningTokens' | 'measured',
  ) => generationJobs.reduce((n, j) => n + j[field], 0)
  const input = sum('inputTokens'),
    output = sum('outputTokens') + sum('reasoningTokens')
  return {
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
    calls: sum('attempts'),
    input,
    output,
    measured: sum('measured'),
    cost: (input * 1.5 + output * 7.5) / 1e6,
  }
}
