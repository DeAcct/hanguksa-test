import { write, prefs } from '../db'
import {
  cardSchema,
  revision,
  requireCurrent,
  UserError,
  type Card,
  type Job,
  type Note,
} from '../types/domain'
import { chunks, fingerprint } from './markdown'
import { generatePart } from './gemini'
import { emptyMemory } from './scheduler'
import { isStudyNote } from './obsidian'

export function pending(n: Note) {
  return (
    isStudyNote(n) &&
    !!n.normalizedContent &&
    n.generatedHash !== n.contentHash &&
    ['linked', 'imported'].includes(n.sourceStatus)
  )
}
type Output = Awaited<ReturnType<typeof generatePart>>[number]
const expired = (j: Job) => Date.now() - j.heartbeat > 300000
async function claim(note: Note, force: boolean, auto: boolean) {
  return write(async (tx) => {
    const current = await tx.objectStore('notes').get(note.id)
    requireCurrent(
      current &&
        current.updatedAt === note.updatedAt &&
        current.normalizedContent &&
        (force ? isStudyNote(current) : pending(current)),
    )
    if (auto)
      requireCurrent((await prefs(tx)).autoGenerateEnabled && current.sourceStatus === 'linked')
    const jobs = tx.objectStore('generationJobs')
    for (const j of await jobs.getAll())
      if (j.status === 'running') {
        requireCurrent(expired(j), '다른 탭에서 문제를 생성 중입니다.')
        await jobs.put({ ...j, status: 'cancelled', completedAt: Date.now() })
      }
    const now = Date.now()
    const job: Job = {
      id: crypto.randomUUID(),
      noteId: note.id,
      contentHash: note.contentHash,
      status: 'running',
      createdAt: now,
      startedAt: now,
      completedAt: null,
      errorCode: null,
      attempts: 0,
      inputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      measured: 0,
      cardCount: 0,
      heartbeat: now,
    }
    await jobs.add(job)
    return job
  })
}
function merge(previous: Card | undefined, item: Output, n: Note): Card {
  const { difficulty, ...data } = item
  const now = Date.now()
  const initial = emptyMemory(now)
  const base = previous ?? {
    ...data,
    id: crypto.randomUUID(),
    sourceDifficulty: difficulty,
    fsrs: initial,
    dueAt: initial.due,
    noteIds: [],
    sourceSnapshots: [],
    userEdited: false,
    archived: false,
    createdAt: now,
    updatedAt: 0,
  }
  const source = { noteId: n.id, contentHash: n.contentHash, evidence: item.evidence }
  const keep = base.userEdited || (data.needsReview && !base.needsReview)
  return {
    ...base,
    ...(keep ? {} : { explanation: item.explanation, evidence: item.evidence }),
    updatedAt: revision(base.updatedAt),
    noteIds: Array.from(new Set([...base.noteIds, n.id])),
    sourceSnapshots: [...base.sourceSnapshots.filter((x) => x.noteId !== n.id), source],
  }
}
export async function generate(
  note: Note,
  key: string,
  signal: AbortSignal,
  force = false,
  auto = false,
) {
  requireCurrent(key, '설정에서 Gemini API 키를 입력하세요.')
  signal.throwIfAborted()
  const job = await claim(note, force, auto)
  const heartbeat = setInterval(() => {
    void write(async (tx) => {
      const jobs = tx.objectStore('generationJobs')
      if ((await jobs.get(job.id))?.status === 'running')
        await jobs.put({ ...job, heartbeat: Date.now() })
    }).catch(() => {})
  }, 60000)
  try {
    const cards = new Map<string, Output>()
    for (const part of chunks(note.normalizedContent)) {
      for (const item of await generatePart(part, key, signal, job)) {
        if (!cards.has(item.fingerprint) || !item.needsReview) cards.set(item.fingerprint, item)
      }
    }
    return await write(async (tx) => {
      const notes = tx.objectStore('notes'),
        jobs = tx.objectStore('generationJobs'),
        store = tx.objectStore('cards')
      const current = await notes.get(note.id)
      requireCurrent(
        current &&
          isStudyNote(current) &&
          current.contentHash === job.contentHash &&
          (await jobs.get(job.id))?.status === 'running',
      )
      if (auto)
        requireCurrent((await prefs(tx)).autoGenerateEnabled && current.sourceStatus === 'linked')
      for (const c of cards.values()) {
        const old = await store.index('fingerprint').get(c.fingerprint)
        await store.put(merge(old, c, current))
      }
      const now = Date.now()
      await notes.put({
        ...current,
        generatedHash: job.contentHash,
        generationStatus: 'done',
        generatedAt: now,
        updatedAt: revision(current.updatedAt),
      })
      await jobs.put({ ...job, status: 'success', completedAt: now, cardCount: cards.size })
      signal.throwIfAborted()
      return cards.size
    })
  } catch (error) {
    await write(async (tx) => {
      const jobs = tx.objectStore('generationJobs'),
        notes = tx.objectStore('notes')
      if ((await jobs.get(job.id))?.status !== 'running') return
      const current = await notes.get(job.noteId)
      if (current?.contentHash === job.contentHash && !signal.aborted)
        await notes.put({
          ...current,
          generationStatus: 'failed',
          updatedAt: revision(current.updatedAt),
        })
      await jobs.put({
        ...job,
        completedAt: Date.now(),
        status: signal.aborted ? 'cancelled' : 'failed',
        errorCode: signal.aborted
          ? 'aborted'
          : error instanceof UserError
            ? error.message.slice(0, 80)
            : 'request',
      })
    })
    throw error
  } finally {
    clearInterval(heartbeat)
  }
}
export async function saveCard(c: Card) {
  const candidate = cardSchema.safeParse({
    ...c,
    fingerprint: await fingerprint(c.question, c.answer),
  })
  requireCurrent(candidate.success, '질문과 정답, 해설, 근거의 내용과 길이를 확인하세요.')
  return write(async (tx) => {
    const store = tx.objectStore('cards')
    const prev = await store.get(c.id)
    requireCurrent(prev && prev.updatedAt === c.updatedAt)
    const dup = await store.index('fingerprint').get(candidate.data.fingerprint)
    requireCurrent(!dup || dup.id === prev.id, '같은 질문과 정답의 카드가 이미 있습니다.')
    await store.put({ ...candidate.data, updatedAt: revision(prev.updatedAt) })
  })
}
