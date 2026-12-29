import { openDB, type DBSchema, type IDBPTransaction } from 'idb'
import {
  defaults,
  type Card,
  type Generated,
  type Job,
  type Note,
  type Preferences,
  type Review,
} from '../types/domain'

// Only completed, validated parts are staged locally. They are not study cards or backup data.
export type GenerationCheckpoint = {
  version: 1
  completed: number
  total: number
  cards: (Generated & { fingerprint: string })[]
}
export type StoredJob = Job & { checkpoint?: GenerationCheckpoint; guarded?: boolean }

interface RecallDB extends DBSchema {
  notes: { key: string; value: Note; indexes: { relativePath: string; contentHash: string } }
  cards: {
    key: string
    value: Card
    indexes: { fingerprint: string; dueAt: number; category: string }
  }
  reviews: { key: string; value: Review; indexes: { cardId: string; reviewedAt: number } }
  settings: { key: string; value: Preferences }
  generationJobs: {
    key: string
    value: StoredJob
    indexes: { noteId: string; contentHash: string }
  }
}
const tables = ['notes', 'cards', 'reviews', 'settings', 'generationJobs'] as const
export type WriteTx = IDBPTransaction<RecallDB, typeof tables, 'readwrite'>
function connect() {
  return openDB<RecallDB>('recall-db', 1, {
    upgrade(db) {
      const notes = db.createObjectStore('notes', { keyPath: 'id' })
      notes.createIndex('relativePath', 'relativePath')
      notes.createIndex('contentHash', 'contentHash')
      const cards = db.createObjectStore('cards', { keyPath: 'id' })
      cards.createIndex('fingerprint', 'fingerprint', { unique: true })
      cards.createIndex('dueAt', 'dueAt')
      cards.createIndex('category', 'category')
      const reviews = db.createObjectStore('reviews', { keyPath: 'id' })
      reviews.createIndex('cardId', 'cardId')
      reviews.createIndex('reviewedAt', 'reviewedAt')
      db.createObjectStore('settings', { keyPath: 'key' })
      const jobs = db.createObjectStore('generationJobs', { keyPath: 'id' })
      jobs.createIndex('noteId', 'noteId')
      jobs.createIndex('contentHash', 'contentHash')
    },
    blocking() {
      void connection?.then((db) => db.close())
    },
  })
}
let connection: ReturnType<typeof connect> | undefined
const database = () => (connection ??= connect())
export async function snapshot() {
  const tx = (await database()).transaction(tables)
  const [notes, cards, reviews, settings, generationJobs] = await Promise.all([
    tx.objectStore('notes').getAll(),
    tx.objectStore('cards').getAll(),
    tx.objectStore('reviews').getAll(),
    tx.objectStore('settings').get('main'),
    tx.objectStore('generationJobs').getAll(),
  ])
  return {
    notes: notes.sort((a, b) =>
      a.relativePath.localeCompare(b.relativePath, 'ko', { numeric: true }),
    ),
    cards,
    reviews,
    settings: settings ?? defaults,
    generationJobs,
  }
}
export type Data = Awaited<ReturnType<typeof snapshot>>
export const prefs = async (tx: WriteTx) =>
  (await tx.objectStore('settings').get('main')) ?? { ...defaults }
let channel: BroadcastChannel | undefined
export function observeChanges(refresh: () => void) {
  if (typeof BroadcastChannel === 'undefined') return
  channel = new BroadcastChannel('recall-db')
  channel.onmessage = refresh
}
// Only await IDB requests inside this callback. Failures roll back the entire change.
export async function write<T>(change: (tx: WriteTx) => Promise<T>) {
  const run = async () => {
    const tx = (await database()).transaction(tables, 'readwrite')
    try {
      const result = await change(tx)
      await tx.objectStore('settings').put({ ...(await prefs(tx)), revision: crypto.randomUUID() })
      await tx.done
      channel?.postMessage('refresh')
      return result
    } catch (error) {
      try {
        tx.abort()
      } catch {
        /* IDB may already have aborted */
      }
      await tx.done.catch(() => {})
      throw error
    }
  }
  return globalThis.navigator?.locks ? navigator.locks.request('recall-write', run) : run()
}
