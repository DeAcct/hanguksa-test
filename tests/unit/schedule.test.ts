import 'fake-indexeddb/auto'
import { expect, test, vi } from 'vitest'
import { snapshot, write } from '../../src/db'
import { generate, pending } from '../../src/services/generation'
import { ingest, isStudyNote } from '../../src/services/obsidian'
import { defaults } from '../../src/types/domain'

test('연결한 폴더에서 .schedule.md로 바뀐 필기는 읽지 않고 목록과 출제에서 제외한다', async () => {
  const folderId = crypto.randomUUID()
  await write(async (tx) => {
    await tx.objectStore('settings').put({ ...defaults, folderId })
  })
  const stem = '제 82회 한능검 진도표'
  const original = { path: stem + '.md', file: new File(['1강 수강 현황'], stem + '.md') }
  const tracker = {
    path: stem + '.schedule.md',
    file: new File(['1강 수강 현황'], stem + '.schedule.md'),
  }
  const read = vi.spyOn(tracker.file, 'text')
  await ingest([original], [], folderId)
  const before = (await snapshot()).notes
  expect(before.filter(pending)).toHaveLength(1)

  await ingest([tracker], before, folderId)
  const excluded = (await snapshot()).notes
  expect(excluded.filter(isStudyNote)).toHaveLength(0)
  expect(excluded.filter(pending)).toHaveLength(0)
  expect(excluded[0]?.id).toBe(before[0]?.id)
  await expect(generate(excluded[0]!, 'test', new AbortController().signal, true)).rejects.toThrow()
  expect((await snapshot()).generationJobs).toHaveLength(0)

  await ingest([original, tracker], excluded, folderId)
  const restored = (await snapshot()).notes
  expect(restored.filter(pending).map((n) => n.id)).toEqual([before[0]!.id])
  expect(read).not.toHaveBeenCalled()
})
