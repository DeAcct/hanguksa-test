import { z } from 'zod'
import { write, prefs, snapshot, type Data } from '../db'
import {
  cardSchema,
  defaults,
  noteSchema,
  reviewSchema,
  jobSchema,
  schedulerVersion,
  settingsSchema,
  requireCurrent,
  UserError,
} from '../types/domain'
import { fingerprint, sha256 } from './markdown'

const format = z.strictObject({
  schemaVersion: z.literal(1),
  exportedAt: z.int().min(1).max(8640000000000000),
  schedulerVersion: z.literal(schedulerVersion),
  notes: z.array(noteSchema),
  cards: z.array(cardSchema),
  reviews: z.array(reviewSchema),
  generationJobs: z.array(jobSchema),
  // Accept backups from versions with retired preferences.
  settings: settingsSchema
    .extend({ autoSyncEnabled: z.boolean().optional(), timeZone: z.string().max(100).optional() })
    .transform(({ autoSyncEnabled: _, timeZone: _zone, ...settings }) => settings),
})
export type Backup = z.infer<typeof format>
export function exportData(data: Data): Backup {
  const settings = settingsSchema.parse(
    Object.fromEntries(
      Object.keys(settingsSchema.shape).map((k) => [
        k,
        data.settings[k as keyof typeof settingsSchema.shape],
      ]),
    ),
  )
  return {
    schemaVersion: 1,
    exportedAt: Date.now(),
    schedulerVersion,
    settings,
    cards: data.cards,
    reviews: data.reviews,
    notes: data.notes,
    generationJobs: data.generationJobs.map(({ checkpoint: _, guarded: _guarded, ...j }) =>
      j.status === 'running' ? { ...j, status: 'cancelled', completedAt: Date.now() } : j,
    ),
  }
}
export function download(name: string, text: string, mime: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: mime }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export async function backup() {
  const data = exportData(await snapshot())
  download('Recall-' + data.exportedAt + '.json', JSON.stringify(data), 'application/json')
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
function check(value: unknown): asserts value {
  requireCurrent(value, '백업에 잘못된 참조, 중복 또는 상태 불일치가 있습니다.')
}
function ids(items: { id: string }[]) {
  const set = new Set(items.map((i) => i.id))
  check(set.size === items.length)
  return set
}
export async function validateBackup(raw: unknown) {
  const result = format.safeParse(raw)
  requireCurrent(result.success, '백업 형식, 일정 상태 또는 버전이 맞지 않습니다.')
  const data = result.data
  const notes = ids(data.notes),
    cards = ids(data.cards)
  ids(data.reviews)
  ids(data.generationJobs)
  check(new Set(data.cards.map((c) => c.fingerprint)).size === cards.size)
  const paths = new Set<string>()
  for (const n of data.notes) {
    const key = JSON.stringify([n.folderId, n.relativePath])
    check(!paths.has(key))
    paths.add(key)
    check(n.contentHash === (await sha256(n.normalizedContent)) && n.updatedAt >= n.createdAt)
    check(
      n.generationStatus !== 'done' ||
        (n.generatedHash === n.contentHash && n.generatedAt !== null),
    )
  }
  for (const c of data.cards) {
    check(c.noteIds.every((id) => notes.has(id)) && new Set(c.noteIds).size === c.noteIds.length)
    check(
      c.sourceSnapshots.length === c.noteIds.length &&
        c.noteIds.every((id) => c.sourceSnapshots.some((s) => s.noteId === id)),
    )
    check(c.fingerprint === (await fingerprint(c.question, c.answer)) && c.updatedAt >= c.createdAt)
  }
  const history = new Map<string, Backup['reviews']>()
  for (const r of data.reviews) {
    check(cards.has(r.cardId) && r.previousDueAt === r.before.due && r.nextDueAt === r.after.due)
    check(
      r.mode === 'practice'
        ? same(r.before, r.after)
        : r.after.last_review === r.reviewedAt && r.after.reps === r.before.reps + 1,
    )
    if (!history.has(r.cardId)) history.set(r.cardId, [])
    history.get(r.cardId)!.push(r)
  }
  for (const c of data.cards) {
    let state = c.fsrs
    let version = Infinity
    for (const r of (history.get(c.id) ?? []).sort((a, b) => b.cardRevision - a.cardRevision)) {
      check(r.cardRevision < version && r.cardRevision <= c.updatedAt)
      check(same(r.revertedAt === null ? r.after : r.before, state))
      version = r.cardRevision
      state = r.before
    }
    check(state.reps === 0)
  }
  for (const j of data.generationJobs)
    check(
      notes.has(j.noteId) &&
        j.status !== 'running' &&
        j.completedAt !== null &&
        j.measured <= j.attempts,
    )
  return data
}
export async function readBackup(file: File) {
  requireCurrent(file.size <= 50 * 1024 * 1024, '50MB 이하의 JSON 백업을 선택하세요.')
  let raw: unknown
  try {
    raw = JSON.parse(await file.text())
  } catch {
    throw new UserError('올바른 JSON 파일이 아닙니다.')
  }
  return validateBackup(raw)
}
export function conflicts(local: Data, other: Backup) {
  const a = format.parse(exportData(local))
  const found = new Set<string>()
  const paths = new Map(a.notes.map((n) => [JSON.stringify([n.folderId, n.relativePath]), n.id]))
  for (const n of other.notes) {
    const existing = paths.get(JSON.stringify([n.folderId, n.relativePath]))
    if (existing && existing !== n.id) found.add(n.id)
  }
  for (const k of ['cards', 'reviews', 'notes', 'generationJobs'] as const) {
    const index = new Map<string, unknown>(a[k].map((x) => [x.id, x]))
    for (const item of other[k])
      if (index.has(item.id) && !same(index.get(item.id), item)) found.add(item.id)
  }
  const byHash = new Map(local.cards.map((c) => [c.fingerprint, c.id]))
  const shared = new Set(local.cards.map((c) => c.id))
  for (const c of other.cards)
    if (byHash.has(c.fingerprint) && byHash.get(c.fingerprint) !== c.id) found.add(c.id)
  const incoming = new Set(other.cards.map((c) => c.id))
  const here = ids(local.reviews),
    there = ids(other.reviews)
  for (const r of other.reviews) if (shared.has(r.cardId) && !here.has(r.id)) found.add(r.cardId)
  for (const r of local.reviews) if (incoming.has(r.cardId) && !there.has(r.id)) found.add(r.cardId)
  return found.size
}
export async function restore(data: Backup | null, replace: boolean, expectedRevision?: string) {
  if (data) data = await validateBackup(data)
  const local = await snapshot()
  if (!replace && data)
    requireCurrent(
      !conflicts(local, data),
      '이력 충돌이 있어 병합할 수 없습니다. 기존 데이터와 전체 교체 중 선택하세요.',
    )
  return write(async (tx) => {
    const settings = await prefs(tx)
    requireCurrent(settings.revision === expectedRevision)
    if (replace) {
      for (const table of ['notes', 'cards', 'reviews', 'generationJobs'] as const)
        await tx.objectStore(table).clear()
      await tx
        .objectStore('settings')
        .put({ ...defaults, ...data?.settings, autoGenerateEnabled: false })
    }
    if (!data) return
    const notes = tx.objectStore('notes')
    for (const n of data.notes)
      if (!(await notes.get(n.id)))
        await notes.add({ ...n, sourceStatus: n.folderId ? 'missing' : 'imported' })
    for (const c of data.cards)
      if (!(await tx.objectStore('cards').get(c.id))) await tx.objectStore('cards').add(c)
    for (const r of data.reviews)
      if (!(await tx.objectStore('reviews').get(r.id))) await tx.objectStore('reviews').add(r)
    for (const j of data.generationJobs)
      if (!(await tx.objectStore('generationJobs').get(j.id)))
        await tx.objectStore('generationJobs').add(j)
  })
}
