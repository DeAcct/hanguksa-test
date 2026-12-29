import { write, prefs, type GenerationCheckpoint, type StoredJob, type WriteTx } from '../db'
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
const generationLock = 'recall-generation'
const inProgress = '다른 탭에서 카드를 생성 중입니다.'

// The browser releases a Web Lock on tab closure, even when no cleanup handler ran.
export async function recoverInterrupted(jobs: StoredJob[]) {
  const active = jobs.find((j) => j.status === 'running' && j.guarded)
  if (!active || !navigator.locks) return false
  return navigator.locks.request(generationLock, { ifAvailable: true }, async (lock) => {
    if (!lock) return false
    return write(async (tx) => {
      const store = tx.objectStore('generationJobs')
      const job = await store.get(active.id)
      if (job?.status === 'running')
        await store.put({ ...job, status: 'cancelled', completedAt: Date.now() })
      return true
    })
  })
}

async function claim(note: Note, force: boolean, auto: boolean, total: number) {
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
    let checkpoint: GenerationCheckpoint | undefined
    for (const j of await jobs.getAll()) {
      let changed = false
      if (j.status === 'running') {
        requireCurrent((j.guarded && navigator.locks) || expired(j), inProgress)
        j.status = 'cancelled'
        j.completedAt = Date.now()
        changed = true
      }
      if (j.noteId === current.id && j.checkpoint) {
        // Move the checkpoint to the new attempt without counting past requests twice.
        if (
          j.contentHash === current.contentHash &&
          j.checkpoint.version === 1 &&
          j.checkpoint.total === total &&
          j.checkpoint.completed < total
        )
          checkpoint = j.checkpoint
        delete j.checkpoint
        changed = true
      }
      if (changed) await jobs.put(j)
    }
    const now = Date.now()
    const job: StoredJob = {
      id: crypto.randomUUID(),
      guarded: !!navigator.locks,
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
    await jobs.add(checkpoint ? { ...job, checkpoint } : job)
    return { job, checkpoint }
  })
}
async function currentNote(tx: WriteTx, job: Job, auto: boolean) {
  const current = await tx.objectStore('notes').get(job.noteId)
  requireCurrent(
    current &&
      isStudyNote(current) &&
      current.contentHash === job.contentHash &&
      (await tx.objectStore('generationJobs').get(job.id))?.status === 'running',
  )
  if (auto)
    requireCurrent((await prefs(tx)).autoGenerateEnabled && current.sourceStatus === 'linked')
  return current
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
  const start = () => generateNote(note, key, signal, force, auto)
  if (!navigator.locks) return start()
  return navigator.locks.request(generationLock, { ifAvailable: true }, (lock) => {
    requireCurrent(lock, inProgress)
    return start()
  })
}

async function generateNote(
  note: Note,
  key: string,
  signal: AbortSignal,
  force: boolean,
  auto: boolean,
) {
  signal.throwIfAborted()
  const parts = chunks(note.normalizedContent)
  const { job, checkpoint } = await claim(note, force, auto, parts.length)
  const heartbeat = setInterval(() => {
    void write(async (tx) => {
      const jobs = tx.objectStore('generationJobs')
      const stored = await jobs.get(job.id)
      if (stored?.status === 'running') await jobs.put({ ...stored, ...job, heartbeat: Date.now() })
    }).catch(() => {})
  }, 60000)
  try {
    const cards = new Map<string, Output>(checkpoint?.cards.map((c) => [c.fingerprint, c]))
    for (let i = checkpoint?.completed ?? 0; i < parts.length; i++) {
      for (const item of await generatePart(parts[i]!, key, signal, job)) {
        if (!cards.has(item.fingerprint) || !item.needsReview) cards.set(item.fingerprint, item)
      }
      signal.throwIfAborted()
      if (i + 1 < parts.length) {
        await write(async (tx) => {
          await currentNote(tx, job, auto)
          await tx.objectStore('generationJobs').put({
            ...job,
            heartbeat: Date.now(),
            checkpoint: {
              version: 1,
              completed: i + 1,
              total: parts.length,
              cards: [...cards.values()],
            },
          })
          signal.throwIfAborted()
        })
      }
    }
    return await write(async (tx) => {
      const notes = tx.objectStore('notes'),
        jobs = tx.objectStore('generationJobs'),
        store = tx.objectStore('cards')
      const current = await currentNote(tx, job, auto)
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
      const stored = await jobs.get(job.id)
      if (stored?.status !== 'running') return
      const current = await notes.get(job.noteId)
      const unchanged = current && isStudyNote(current) && current.contentHash === job.contentHash
      if (unchanged && !signal.aborted)
        await notes.put({
          ...current,
          generationStatus: 'failed',
          updatedAt: revision(current.updatedAt),
        })
      await jobs.put({
        ...(unchanged ? stored : {}),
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
