import 'fake-indexeddb/auto'
import { afterEach, expect, test, vi } from 'vitest'
import { snapshot } from '../../src/db'
import { exportData, restore, validateBackup } from '../../src/services/backup'
import { generate } from '../../src/services/generation'
import { ingest } from '../../src/services/obsidian'
import { generated, response } from '../fixtures/cards'

const first = generated.evidence + '가'.repeat(11980)
const second = '백제를 세운 인물은 온조이다.'
const other = { ...generated, question: '백제를 세운 인물은?', answer: '온조', evidence: second }
async function load(text: string) {
  const path = '강의.md'
  await ingest([{ path, file: new File([text], path) }], (await snapshot()).notes)
  return (await snapshot()).notes[0]!
}
afterEach(async () => {
  vi.unstubAllGlobals()
  await restore(null, true, (await snapshot()).settings.revision)
})

test.each(['503', '취소'])(
  '%s 이후 완료된 구간은 재전송하지 않고 한 번만 반영한다',
  async (reason) => {
    vi.stubGlobal('navigator', { onLine: true })
    const note = await load(first + '\n' + second)
    const controller = new AbortController()
    const sent: string[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const part = JSON.parse(String(init.body)).contents[0].parts[0].text
      sent.push(part)
      if (part === first) return Response.json(response())
      if (sent.length === 2) {
        if (reason === '503')
          return new Response(null, { status: 503, headers: { 'Retry-After': '121' } })
        controller.abort()
        return Response.json(response([{ ...other, question: '취소 후 도착한 응답' }]))
      }
      return Response.json(response([generated, other]))
    })
    await expect(generate(note, 'test', controller.signal)).rejects.toThrow()
    const paused = await snapshot()
    expect(sent).toEqual([first, second])
    expect(paused.cards).toHaveLength(0)
    expect(paused.notes[0]!.generatedHash).toBeNull()
    const backup = await validateBackup(exportData(paused))
    expect(JSON.stringify(backup)).not.toContain(generated.question)
    await generate(paused.notes[0]!, 'test', new AbortController().signal)
    expect(sent.slice(2)).toEqual([second])
    const complete = await snapshot()
    expect(complete.notes[0]!.generatedHash).toBe(note.contentHash)
    expect(complete.cards.map((c) => c.answer).sort()).toEqual(['온조', '주몽'])
    expect(complete.cards.every((c) => !c.needsReview)).toBe(true)
    expect(complete.generationJobs.map((j) => j.attempts).sort()).toEqual([1, 2])
    // The simulated late response reports usage even though its cards are discarded.
    expect(complete.generationJobs.reduce((sum, j) => sum + j.inputTokens, 0)).toBe(
      reason === '503' ? 200 : 300,
    )
    expect(JSON.stringify(complete.generationJobs)).not.toContain(generated.question)
  },
)

test('본문이 달라지면 예전 구간을 폐기하고 처음부터 생성한다', async () => {
  vi.stubGlobal('navigator', { onLine: true })
  const note = await load(first + '\n' + second)
  const signal = new AbortController().signal
  const fetch = vi
    .fn(async () => Response.json(response([other])))
    .mockImplementationOnce(async () => Response.json(response()))
    .mockImplementationOnce(async () => new Response(null, { status: 400 }))
  vi.stubGlobal('fetch', fetch)
  await expect(generate(note, 'test', signal)).rejects.toThrow()
  const changed = await load('수정' + first + '\n' + second)
  await generate(changed, 'test', signal)
  expect(fetch).toHaveBeenCalledTimes(4)
  expect((await snapshot()).cards.map((c) => c.answer)).toEqual(['온조'])
})
