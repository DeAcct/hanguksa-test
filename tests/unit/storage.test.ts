import 'fake-indexeddb/auto'
import { expect, test, vi } from 'vitest'
import { write, snapshot } from '../../src/db'
import { generate, saveCard } from '../../src/services/generation'
import { ingest } from '../../src/services/obsidian'
import { preview, rateCard, undo } from '../../src/services/scheduler'
import { exportData, restore, validateBackup, conflicts } from '../../src/services/backup'
import { generated, response } from '../fixtures/cards'
import { defaults } from '../../src/types/domain'
import { remind } from '../../src/services/notifications'
import { statistics } from '../../src/services/statistics'

test('동기화, 생성, 평가, 검증 실패 시 원자성', async () => {
  vi.stubGlobal('navigator', { onLine: true })
  const mock = vi.fn(async () => Response.json(response()))
  vi.stubGlobal('fetch', mock)
  const folderId = crypto.randomUUID()
  await write(async (tx) => {
    await tx.objectStore('settings').put({ ...defaults, folderId })
  })
  const sync = async (name: string, content: string) =>
    ingest([{ path: name, file: new File([content], name) }], (await snapshot()).notes, folderId)
  await sync('1.md', generated.evidence)
  const note = (await snapshot()).notes[0]!
  const signal = new AbortController().signal
  await Promise.allSettled([generate(note, 'test', signal), generate(note, 'test', signal)])
  expect(mock).toHaveBeenCalledTimes(1)
  await sync('2.md', generated.evidence + '\n- [x] 완료')
  let data = await snapshot()
  expect(data.notes).toHaveLength(1)
  expect(data.notes[0]).toMatchObject({ id: note.id, generationStatus: 'done', name: '2.md' })
  const c = data.cards[0]!
  const choice = preview(c, 0.95, Date.now())[2]!
  const first = await rateCard(c, choice, 'review', 3000)
  await expect(rateCard(c, choice, 'review', 200)).rejects.toThrow()
  expect((await snapshot()).cards[0]?.fsrs).toEqual(choice.after)
  await undo(first.id)
  data = await snapshot()
  expect(data.cards[0]?.fsrs).toEqual(c.fsrs)
  expect(data.reviews[0]?.revertedAt).toBeTruthy()
  const current = data.cards[0]!
  const again = await rateCard(current, preview(current, 0.95, Date.now())[0]!, 'review', 1000)
  const rated = (await snapshot()).cards[0]!
  await saveCard({ ...rated, userEdited: true, explanation: '직접 수정' })
  await expect(undo(again.id)).rejects.toThrow()
  await sync('2.md', generated.evidence + '\n새 필기')
  await generate((await snapshot()).notes[0]!, 'test', signal)
  data = await snapshot()
  expect(data.cards).toHaveLength(1)
  expect(data.cards[0]).toMatchObject({ id: c.id, explanation: '직접 수정', fsrs: rated.fsrs })
  const backup = await validateBackup(JSON.parse(JSON.stringify(exportData(data))))
  expect(backup.settings).not.toHaveProperty('folderHandle')
  const legacy = await validateBackup({
    ...backup,
    settings: { ...backup.settings, autoSyncEnabled: true, timeZone: 'Asia/Seoul' },
  })
  expect(legacy.settings).toEqual(backup.settings)
  expect(conflicts(data, backup)).toBe(0)
  expect(conflicts(data, { ...backup, reviews: [] })).toBeGreaterThan(0)
  await expect(restore({ ...backup, notes: [] }, true, data.settings.revision)).rejects.toThrow()
  await expect(validateBackup({ ...backup, cards: [c, c] })).rejects.toThrow()
  await expect(validateBackup({ ...backup, apiKey: 'unexpected' })).rejects.toThrow()
  expect((await snapshot()).reviews).toEqual(data.reviews)
  await restore(backup, true, data.settings.revision)
  expect((await snapshot()).cards).toEqual(data.cards)
  const restored = (await snapshot()).notes[0]!
  mock.mockImplementationOnce(async () => new Response('bad json'))
  await expect(generate(restored, 'test', signal, true)).rejects.toThrow()
  const abort = new AbortController()
  mock.mockImplementationOnce(async () => {
    abort.abort()
    return Response.json(response([]))
  })
  await expect(generate((await snapshot()).notes[0]!, 'test', abort.signal, true)).rejects.toThrow()
  expect((await snapshot()).cards).toEqual(data.cards)
  const saved = await snapshot()
  const stale = saved.notes[0]!
  mock.mockImplementationOnce(async () => {
    await write(async (tx) => {
      await tx
        .objectStore('notes')
        .put({ ...stale, contentHash: 'a'.repeat(64), updatedAt: Date.now() + 1 })
    })
    return Response.json(response([{ ...generated, question: '오래된 응답' }]))
  })
  await expect(generate(stale, 'test', signal, true)).rejects.toThrow()
  expect((await snapshot()).cards).toEqual(data.cards)
  await restore(backup, true, (await snapshot()).settings.revision)
  const practiceCard = (await snapshot()).cards[0]!
  await rateCard(practiceCard, preview(practiceCard, 0.95, Date.now())[2]!, 'practice', 1500)
  const afterPractice = await snapshot()
  expect(afterPractice.cards[0]!.fsrs).toEqual(practiceCard.fsrs)
  const practice = afterPractice.reviews.find((r) => r.mode === 'practice')!
  const history = {
    ...afterPractice,
    reviews: [
      ...['2026-12-31T23:59', '2027-01-01T00:00', '2027-01-01T01:00'].map((date) => ({
        ...practice,
        reviewedAt: Date.parse(date),
      })),
      { ...practice, reviewedAt: Date.parse('2027-01-02T02:00'), revertedAt: Date.now() },
    ],
  }
  const stats = statistics(history, Date.parse('2027-01-02T05:00'))
  expect(stats).toMatchObject({
    total: 0,
    practice: 3,
    current: 2,
    longest: 2,
    studyDays: 2,
    uniqueCards: 1,
  })
  expect(stats.activity.get('2027-01-01')).toBe(2)
  expect(statistics(history, Date.parse('2027-01-03T05:00')).current).toBe(0)
  await validateBackup(exportData(afterPractice))
  vi.unstubAllGlobals()
})

test('권한이 있는 두 탭에서 동시에 알림을 확인해도 하루 한 번만 표시한다', async () => {
  const showNotification = vi.fn()
  vi.stubGlobal('navigator', {
    serviceWorker: { getRegistration: async () => ({ active: true, showNotification }) },
  })
  vi.stubGlobal('Notification', { permission: 'granted' })
  const s = { ...defaults, reminderEnabled: true }
  await write(async (tx) => {
    await tx.objectStore('settings').put(s)
  })
  const at = Date.parse('2026-12-29T20:00')
  await remind(s, at - 1000)
  expect(showNotification).not.toHaveBeenCalled()
  await Promise.all([remind(s, at), remind(s, at)])
  expect(showNotification).toHaveBeenCalledTimes(1)
  vi.stubGlobal('Notification', { permission: 'denied' })
  await remind(s, at + 86400000)
  expect(showNotification).toHaveBeenCalledTimes(1)
  vi.unstubAllGlobals()
})
