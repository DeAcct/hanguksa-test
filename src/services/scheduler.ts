import { createEmptyCard, fsrs, State, type Card as FSRSCard } from 'ts-fsrs'
import { prefs, write } from '../db'
import {
  requireCurrent,
  revision,
  schedulerVersion,
  type Card,
  type Memory,
  type Review,
  type Settings,
} from '../types/domain'
import { day } from './time'

function serialize(c: FSRSCard): Memory {
  return { ...c, due: c.due.getTime(), last_review: c.last_review?.getTime() }
}
function deserialize(m: Memory): FSRSCard {
  return {
    ...m,
    due: new Date(m.due),
    last_review: m.last_review === undefined ? undefined : new Date(m.last_review),
  }
}
export const emptyMemory = (now: number) => serialize(createEmptyCard(new Date(now)))
const base = fsrs()
export const recall = (c: Card, now: number) =>
  c.fsrs.reps ? base.retrievability(deserialize(c.fsrs), new Date(now)) : 0
export function preview(c: Card, retention: number, now: number) {
  const results = fsrs({ request_retention: retention }).repeat(deserialize(c.fsrs), new Date(now))
  return ([1, 2, 3, 4] as const).map((rating) => ({
    rating,
    after: serialize(results[rating].card),
    now,
    retention,
  }))
}

const active = (c: Card) => !c.archived && !c.needsReview
function spread(cards: Card[]) {
  const ordered: Card[] = []
  while (cards.length) {
    const prev = ordered.at(-1)
    const i = cards.findIndex(
      (c) => c.category !== prev?.category && c.noteIds[0] !== prev?.noteIds[0],
    )
    const j = i < 0 ? cards.findIndex((c) => c.noteIds[0] !== prev?.noteIds[0]) : i
    ordered.push(...cards.splice(Math.max(0, j), 1))
  }
  return ordered
}
export function studyPlan(cards: Card[], reviews: Review[], s: Settings, now: number) {
  const today = day(now)
  const done = reviews.filter(
    (r) => !r.revertedAt && r.mode === 'review' && day(r.reviewedAt) === today,
  )
  const introduced = done.filter((r) => !r.before.reps).length
  const pool = cards.filter(active).sort((a, b) => a.dueAt - b.dueAt)
  const fresh = pool.filter((c) => !c.fsrs.reps)
  const scheduled = pool.filter((c) => c.fsrs.reps)
  const due = scheduled.filter((c) => c.dueAt <= now)
  const late = (c: Card) => day(c.dueAt) < today
  const learning = due.filter((c) => c.fsrs.state !== State.Review)
  const mature = due.filter((c) => c.fsrs.state === State.Review)
  const later = scheduled.filter((c) => c.dueAt > now && day(c.dueAt) === today)
  const queue = [
    ...[
      ...spread(learning),
      ...spread(mature.filter(late)),
      ...spread(mature.filter((c) => !late(c))),
    ].slice(0, Math.max(0, s.dailyReviewLimit - done.length + introduced)),
    ...spread(fresh.slice(0, Math.max(0, s.dailyNewCardLimit - introduced))),
  ]
  return {
    queue,
    done: done.length,
    overdue: due.filter(late).length,
    fresh: fresh.length,
    later: later.length,
    limited: due.length + fresh.length - queue.length,
    next: scheduled.find((c) => c.dueAt > now)?.dueAt,
  }
}
export function practiceQueues(cards: Card[], reviews: Review[], queue: Card[], now: number) {
  const wrong = new Map<string, number>()
  const latest = new Map<string, Review>()
  for (const r of reviews) {
    if (r.revertedAt) continue
    if (r.rating === 1) wrong.set(r.cardId, (wrong.get(r.cardId) ?? 0) + 1)
    if (r.reviewedAt > (latest.get(r.cardId)?.reviewedAt ?? -1)) latest.set(r.cardId, r)
  }
  const risk = (c: Card) => recall(c, now) - Math.min(wrong.get(c.id) ?? 0, 5) * 0.15
  const focus = cards
    .filter(active)
    .map((c) => ({ c, risk: risk(c) }))
    .sort((a, b) => a.risk - b.risk)
    .map((x) => x.c)
  const cutoff = now - 24 * 60 * 60 * 1000
  return {
    general: queue,
    focus,
    weak: focus.filter((c) => (wrong.get(c.id) ?? 0) >= 2 || latest.get(c.id)?.rating === 1),
    delayed: queue.filter(
      (c) =>
        c.fsrs.last_review !== undefined &&
        Math.max(c.fsrs.last_review, latest.get(c.id)?.reviewedAt ?? 0) <= cutoff,
    ),
  }
}
export function rateCard(
  card: Card,
  choice: ReturnType<typeof preview>[number],
  mode: Review['mode'],
  responseTimeMs: number,
) {
  return write(async (tx) => {
    const cards = tx.objectStore('cards')
    const current = await cards.get(card.id)
    requireCurrent(current && current.updatedAt === card.updatedAt && active(current))
    if (mode === 'review') {
      const s = await prefs(tx)
      requireCurrent(s.desiredRetention === choice.retention && day(choice.now) === day(Date.now()))
      const plan = studyPlan(
        await cards.getAll(),
        await tx.objectStore('reviews').getAll(),
        s,
        choice.now,
      )
      requireCurrent(plan.queue.some((c) => c.id === card.id))
    }
    const after = mode === 'practice' ? current.fsrs : choice.after
    const updatedAt = revision(current.updatedAt)
    const review: Review = {
      id: crypto.randomUUID(),
      cardId: card.id,
      rating: choice.rating,
      before: current.fsrs,
      after,
      previousDueAt: current.dueAt,
      nextDueAt: after.due,
      schedulerVersion,
      mode,
      revertedAt: null,
      responseTimeMs,
      reviewedAt: choice.now,
      cardRevision: updatedAt,
    }
    await cards.put({ ...current, fsrs: after, dueAt: after.due, updatedAt })
    await tx.objectStore('reviews').add(review)
    return review
  })
}
export function undo(id: string) {
  return write(async (tx) => {
    const reviews = tx.objectStore('reviews')
    const review = await reviews.get(id)
    requireCurrent(review && !review.revertedAt)
    const cards = tx.objectStore('cards')
    const c = await cards.get(review.cardId)
    requireCurrent(
      c && c.updatedAt === review.cardRevision,
      '이 카드에 더 최근 변경이 있어 평가를 취소할 수 없습니다.',
    )
    await cards.put({
      ...c,
      fsrs: review.before,
      dueAt: review.previousDueAt,
      updatedAt: revision(c.updatedAt),
    })
    await reviews.put({ ...review, revertedAt: Date.now() })
  })
}
