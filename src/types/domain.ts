import { z } from 'zod'

export const schedulerVersion = 'ts-fsrs@6.0.1 / FSRS-6'
const count = z.int().nonnegative()
const time = count.max(8640000000000000)
const id = z.uuid()
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const text = (max = 4096) => z.string().trim().min(1).max(max)
const stamp = { id, createdAt: time, updatedAt: time }
export const types = ['recall', 'cloze', 'true_false', 'chronology', 'compare'] as const
export const typeNames = {
  recall: '단답형',
  cloze: '빈칸',
  true_false: '참과 거짓',
  chronology: '순서 배열',
  compare: '개념 비교',
}
export const ratings = ['다시', '어려움', '보통', '쉬움']
export const fields = z.strictObject({
  keyword: text(256),
  question: text(2000),
  answer: text(2000),
  explanation: text(),
  evidence: text(),
  category: text(128),
  tags: z.array(text(80)).max(40),
  type: z.enum(types),
  needsReview: z.boolean(),
})
export const difficulty = z.int().min(1).max(3)
export const generatedSchema = fields.extend({ difficulty })
export const noteSchema = z.strictObject({
  ...stamp,
  name: text(512),
  relativePath: text(),
  contentHash: hash,
  generatedHash: hash.nullable(),
  lastModified: time,
  size: count,
  normalizedContent: z.string().max(5_000_000),
  generationStatus: z.enum(['new', 'changed', 'done', 'failed']),
  generatedAt: time.nullable(),
  sourceStatus: z.enum(['imported', 'linked', 'missing', 'denied']),
  excludedBySchedule: z.literal(true).optional(),
  folderId: id.nullable(),
})
export const memorySchema = z
  .strictObject({
    due: time,
    state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
    stability: z.number().nonnegative(),
    difficulty: z.number().min(0).max(10),
    scheduled_days: count,
    reps: count,
    lapses: count,
    learning_steps: count,
    last_review: time.optional(),
  })
  .refine(
    (m) =>
      m.lapses <= m.reps &&
      (m.state === 0
        ? !m.reps && m.last_review === undefined
        : m.reps > 0 &&
          m.stability > 0 &&
          m.difficulty >= 1 &&
          m.last_review !== undefined &&
          m.due >= m.last_review),
  )
export const cardSchema = fields
  .extend({
    ...stamp,
    noteIds: z.array(id).min(1),
    sourceDifficulty: difficulty,
    fingerprint: hash,
    sourceSnapshots: z
      .array(z.strictObject({ noteId: id, contentHash: hash, evidence: text() }))
      .min(1),
    userEdited: z.boolean(),
    fsrs: memorySchema,
    dueAt: time,
    archived: z.boolean(),
  })
  .refine((c) => c.fsrs.due === c.dueAt)
export const reviewSchema = z.strictObject({
  id,
  cardId: id,
  rating: z.int().min(1).max(4),
  reviewedAt: time,
  responseTimeMs: count,
  before: memorySchema,
  after: memorySchema,
  previousDueAt: time,
  nextDueAt: time,
  schedulerVersion: z.literal(schedulerVersion),
  mode: z.enum(['review', 'practice']),
  revertedAt: time.nullable(),
  cardRevision: time,
})
export const jobSchema = z.strictObject({
  id,
  noteId: id,
  contentHash: hash,
  status: z.enum(['running', 'success', 'failed', 'cancelled']),
  attempts: count,
  errorCode: z.string().max(80).nullable(),
  startedAt: time,
  createdAt: time,
  completedAt: time.nullable(),
  inputTokens: count,
  outputTokens: count,
  reasoningTokens: count,
  measured: count,
  cardCount: count,
  heartbeat: time,
})
export const settingsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  dailyNewCardLimit: count.max(5000),
  dailyReviewLimit: count.max(10000),
  desiredRetention: z.number().min(0.7).max(0.99),
  examDate: z.iso.date(),
  reminderEnabled: z.boolean(),
  reminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  autoGenerateEnabled: z.boolean(),
  theme: z.enum(['system', 'light', 'dark']),
  timeZone: text(100).refine((zone) => {
    try {
      new Intl.DateTimeFormat('ko', { timeZone: zone })
      return true
    } catch {
      return false
    }
  }),
})
export type Settings = z.infer<typeof settingsSchema>
export type Note = z.infer<typeof noteSchema>
export type Card = z.infer<typeof cardSchema>
export type Memory = z.infer<typeof memorySchema>
export type Review = z.infer<typeof reviewSchema>
export type Job = z.infer<typeof jobSchema>
export type Generated = z.infer<typeof generatedSchema>
export type Preferences = Settings & {
  key: 'main'
  folderHandle?: FileSystemDirectoryHandle
  folderId?: string
  lastReminder?: string
  lastSync?: number
  revision?: string
}
export const defaults: Preferences = {
  key: 'main',
  schemaVersion: 1,
  dailyNewCardLimit: 40,
  dailyReviewLimit: 200,
  desiredRetention: 0.95,
  examDate: '2027-02-13',
  reminderEnabled: false,
  reminderTime: '20:00',
  autoGenerateEnabled: false,
  theme: 'system',
  timeZone: 'Asia/Seoul',
}
export class UserError extends Error {}
export function requireCurrent(
  ok: unknown,
  message = '다른 작업에서 데이터가 바뀌었습니다. 새로 확인한 뒤 다시 시도하세요.',
): asserts ok {
  if (!ok) throw new UserError(message)
}
export const revision = (previous: number) => Math.max(Date.now(), previous + 1)
