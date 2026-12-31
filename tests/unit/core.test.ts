import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { normalizeMarkdown, sha256, fingerprint, chunks } from '../../src/services/markdown'
import { validateResponse, generatePart, usage } from '../../src/services/gemini'
import { calendar } from '../../src/services/calendar'
import { defaults, type Job, type Card, type Review } from '../../src/types/domain'
import { generated, response } from '../fixtures/cards'
import { eligible } from '../../src/services/obsidian'
import { emptyMemory, practiceQueues, preview, studyPlan } from '../../src/services/scheduler'
import { day, reviewTime } from '../../src/services/time'

const source = readFileSync('tests/fixtures/lecture.md', 'utf8')
const clean = normalizeMarkdown(source)
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
describe('학습 본문', () => {
  it('체크박스와 표의 변경을 무시하고 원문 근거를 보존한다', async () => {
    expect(clean).toBe('고대\n' + generated.evidence)
    const more = source.replace('[ ]', '[x]') + '\n| 복습일 | 결과 |\n|---|---|\n| 1월 | 완료 |'
    expect(await sha256(normalizeMarkdown(more))).toBe(await sha256(clean))
    expect(normalizeMarkdown('[[고대|삼국]]\n|국가|왕|\n|---|---|\n|신라|지증왕|')).toContain(
      '삼국\n|국가|왕|',
    )
    expect(await fingerprint('질문  하나', '강')).toBe(
      await fingerprint('질문 하나', '강'.normalize('NFD')),
    )
    expect(await fingerprint('질문 하나', '강')).not.toBe(await fingerprint('질문 하나', '강?'))
  })
  it('범위 밖 파일과 숨김 폴더를 제외한다', () => {
    expect(
      ['a/b.MD', '.obsidian/n.md', 'a/templates/a.md', '설정.md', 'a.png'].filter(eligible),
    ).toEqual(['a/b.MD'])
    expect(chunks('abcde\n가나다라\n끝', 6)).toEqual(['abcde', '가나다라\n끝'])
    expect(chunks('abcde\n가나다라\n마지막', 6)).toEqual(['abcde', '가나다라', '마지막'])
  })
  it('파일명 끝이 .schedule.md인 경우에만 진도표로 구분한다', () => {
    const notes = [
      '진도표.md',
      '한능검/제 82회 한능검 진도표.md',
      '진도표/01강.md',
      'schedule.md',
      'myschedule.md',
      '한능검 schedule.md',
      '필기.schedule.보충.md',
      '폴더.schedule.md/02강.md',
    ]
    expect(
      ['제 82회 한능검 진도표.schedule.md', '한능검/82회.심화.SCHEDULE.MD', ...notes].filter(
        eligible,
      ),
    ).toEqual(notes)
  })
})
describe('Gemini', () => {
  const primary =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent'
  const fallback =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent'

  it('503 이후 Hydrogen으로 같은 요청을 보내고 새 요청은 Helium으로 시작한다', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { onLine: true })
    const fetch = vi
      .fn(async (_url: string, _options: RequestInit) => Response.json(response()))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
    vi.stubGlobal('fetch', fetch)
    const job = {
      attempts: 0,
      inputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      measured: 0,
    } as Job
    const signal = new AbortController().signal
    const first = generatePart(clean, 'test', signal, job)
    await vi.runAllTimersAsync()
    expect(await first).toMatchObject([generated])
    expect(fetch.mock.calls[1]?.[1]).toEqual(fetch.mock.calls[0]?.[1])
    expect(job).toMatchObject({
      attempts: 2,
      inputTokens: 100,
      outputTokens: 30,
      reasoningTokens: 20,
      measured: 1,
    })
    await generatePart(clean, 'test', signal, job)
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([primary, fallback, primary])
  })

  it('503 대기 중에 취소하면 대체 요청을 보내지 않는다', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { onLine: true })
    const fetch = vi.fn(async () => new Response(null, { status: 503 }))
    vi.stubGlobal('fetch', fetch)
    const controller = new AbortController()
    const result = expect(
      generatePart(clean, 'test', controller.signal, { attempts: 0 } as Job),
    ).rejects.toMatchObject({ name: 'AbortError' })
    await vi.advanceTimersByTimeAsync(500)
    controller.abort()
    await result
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('근거가 없으면 검토로 보내고 공백, 중복, 추론을 제외한다', async () => {
    const data = response([
      generated,
      generated,
      { ...generated, question: ' ' },
      { ...generated, question: '두 번째?', evidence: '없는 문장' },
    ])
    expect((await validateResponse(data, clean)).map((c) => c.needsReview)).toEqual([false, true])
    expect(usage(data)).toEqual({ inputTokens: 100, outputTokens: 30, reasoningTokens: 20 })
    expect(await validateResponse(response([]), clean)).toEqual([])
  })
  it.each([
    {},
    response([{ ...generated, extra: 'x' }]),
    response([{ ...generated, difficulty: 4 }]),
    { candidates: [{ finishReason: 'MAX_TOKENS' }] },
  ])('부적합 응답 거절', async (value) => {
    await expect(validateResponse(value, clean)).rejects.toThrow()
  })
  it.each([
    [400, 1],
    [401, 1],
    [403, 1],
    [429, 4],
    [500, 4],
    [503, 4],
  ])('HTTP %i 재시도 제한', async (status, count) => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { onLine: true })
    const fetch = vi.fn(
      async (_url: string) => new Response('', { status, headers: { 'Retry-After': '5' } }),
    )
    vi.stubGlobal('fetch', fetch)
    const promise = expect(
      generatePart(clean, 'test', new AbortController().signal, { attempts: 0 } as Job),
    ).rejects.toThrow(status === 503 ? /HTTP 503\)\n잠시 후 다시 생성하세요/ : /./)
    await vi.advanceTimersByTimeAsync(4999)
    expect(fetch).toHaveBeenCalledTimes(1)
    await vi.runAllTimersAsync()
    await promise
    expect(fetch).toHaveBeenCalledTimes(count)
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      primary,
      ...Array(count - 1).fill(status === 503 ? fallback : primary),
    ])
  })
})
describe('복습 정책', () => {
  const now = Date.parse('2026-12-29T09:00')
  it('점검은 24시간 전까지 평가한 정규 카드만, 취약점은 최근 또는 반복 오답만 포함한다', () => {
    const yesterday = now - 86400000
    const card = (id: string) =>
      ({
        id,
        fsrs: preview({ fsrs: emptyMemory(yesterday) } as Card, 0.95, yesterday)[2]!.after,
      }) as Card
    const a = card('a'),
      b = card('b'),
      c = card('c'),
      d = card('d')
    const review = (cardId: string, rating: number, offset: number) =>
      ({ cardId, rating, reviewedAt: yesterday + offset }) as Review
    const queues = practiceQueues(
      [a, b, c, d, { ...a, archived: true }],
      [
        review('a', 3, 0),
        review('a', 1, -1),
        review('a', 1, -2),
        review('b', 3, 1),
        review('b', 1, -1),
        { ...review('b', 1, 2), revertedAt: now },
        review('c', 1, 0),
      ],
      [a, b],
      now,
    )
    expect(queues.focus).toHaveLength(4)
    expect(queues.weak).toEqual([a, c])
    expect(queues.delayed).toEqual([a])
  })
  it('FSRS-6 고정 입력의 실제 4개 간격을 반환한다', () => {
    const c = { fsrs: emptyMemory(now) } as Card
    const choices = preview(c, 0.95, now)
    expect(choices.map((r) => r.after.due - now)).toEqual([60000, 330000, 600000, 259200000])
    expect(choices[2]?.after.stability).toBe(2.3065)
  })
  it('당일 나중에 만료될 카드와 초과분을 분리한다', () => {
    const c = (id: string, state: number, due: number) =>
      ({
        id,
        dueAt: now + due,
        fsrs: { reps: state ? 1 : 0, state },
        category: id,
        noteIds: [id],
      }) as Card
    const plan = studyPlan(
      [
        c('new', 0, 0),
        c('late', 2, -86400000),
        c('later', 2, 1000),
        c('now', 2, -1),
        c('learn', 3, -1),
        { ...c('x', 0, 0), needsReview: true },
      ],
      [],
      { ...defaults, dailyReviewLimit: 2 },
      now,
    )
    expect(plan.queue.map((c) => c.id)).toEqual(['learn', 'late', 'new'])
    expect(plan).toMatchObject({ later: 1, limited: 1, overdue: 1 })
    expect(day(now - 1)).toBe('2026-12-29')
  })
  it('현지 시각 일정과 일일 VALARM을 CRLF로 내보낸다', () => {
    const ics = calendar(defaults, '2026-12-30', now)
    const start = new Date(2026, 11, 29, 20)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace('.000Z', 'Z')
    expect(ics).toContain('DTSTART:' + start + '\r\n')
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })
})

it('다음 복습까지 남은 시간을 읽기 쉽게 표시한다', () => {
  const now = Date.now()
  const minute = 60000
  expect(reviewTime(now, now)).toBe('지금')
  expect(reviewTime(now + 1, now)).toBe('1분 뒤')
  expect(reviewTime(now + 60 * minute, now)).toBe('1시간 뒤')
  expect(reviewTime(now + 7 * 86400000, now)).toBe('일주일 뒤')
})
