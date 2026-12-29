import { z } from 'zod'
import {
  CARD_RESPONSE_SCHEMA,
  endpoint,
  FALLBACK_MODEL,
  PRIMARY_MODEL,
  SYSTEM_PROMPT,
} from '../config/ai'
import { generatedSchema, UserError, type Job } from '../types/domain'
import { fingerprint } from './markdown'

const envelope = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.literal('STOP'),
        content: z.object({
          parts: z.array(
            z.object({ text: z.string().optional(), thought: z.boolean().optional() }),
          ),
        }),
      }),
    )
    .min(1),
  promptFeedback: z.object({ blockReason: z.never().optional() }).optional(),
})
const token = z.int().nonnegative()
const metadata = z.object({
  usageMetadata: z.object({
    promptTokenCount: token,
    candidatesTokenCount: token.optional(),
    thoughtsTokenCount: token.default(0),
    totalTokenCount: token.optional(),
  }),
})
export function usage(value: unknown) {
  const info = metadata.safeParse(value)
  if (!info.success) return
  const u = info.data.usageMetadata
  if (u.totalTokenCount === undefined && u.candidatesTokenCount === undefined) return
  const sum =
    u.totalTokenCount === undefined
      ? (u.candidatesTokenCount ?? 0) + u.thoughtsTokenCount
      : u.totalTokenCount - u.promptTokenCount
  const reasoningTokens = Math.max(0, Math.min(sum, u.thoughtsTokenCount))
  return {
    inputTokens: u.promptTokenCount,
    outputTokens: Math.max(0, sum - reasoningTokens),
    reasoningTokens,
  }
}
const payloadSchema = z.strictObject({
  cards: z
    .array(
      generatedSchema.extend({
        question: z.string().trim().max(2000),
        answer: z.string().trim().max(2000),
      }),
    )
    .max(250),
})
export async function validateResponse(value: unknown, source: string) {
  const result = envelope.safeParse(value)
  if (!result.success)
    throw new UserError('응답이 차단되거나 잘렸습니다. 필기 범위와 출력 한도를 확인하세요.')
  const text = result.data.candidates[0]!.content.parts.filter((p) => !p.thought)
    .map((p) => p.text ?? '')
    .join('')
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new UserError('응답 JSON이 불완전합니다. 다시 생성하세요.')
  }
  const checked = payloadSchema.safeParse(data)
  if (!checked.success)
    throw new UserError('카드 형식이 맞지 않습니다. 필기를 확인하고 다시 생성하세요.')
  const seen = new Set<string>()
  const cards = []
  for (const c of checked.data.cards) {
    if (!c.question || !c.answer) continue
    const key = await fingerprint(c.question, c.answer)
    if (seen.has(key)) continue
    seen.add(key)
    const suspicious =
      !source.includes(c.evidence) ||
      c.question.length > 200 ||
      c.answer.length > 300 ||
      /\?.+\?/.test(c.question)
    cards.push({ ...c, needsReview: c.needsReview || suspicious, fingerprint: key })
  }
  return cards
}

export function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const abort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, ms)
    signal.addEventListener('abort', abort, { once: true })
  })
}
const networkError =
  'Google에 연결할 수 없습니다. 인터넷 연결과 브라우저의 CORS 차단 여부를 확인하세요.'
export async function generatePart(source: string, key: string, signal: AbortSignal, job: Job) {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: source }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: CARD_RESPONSE_SCHEMA,
      thinkingConfig: { thinkingLevel: 'LOW' },
      maxOutputTokens: 8192,
    },
  })
  let url = endpoint(PRIMARY_MODEL)
  for (let retry = 0; ; retry++) {
    signal.throwIfAborted()
    if (!navigator.onLine) throw new UserError('오프라인입니다. 연결 후 다시 생성하세요.')
    job.attempts++
    let res: Response | undefined
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        signal,
        body,
        cache: 'no-store',
        redirect: 'error',
        credentials: 'omit',
      })
    } catch {
      signal.throwIfAborted()
    }
    if (!res || res.status >= 500 || res.status === 429) {
      const quota = res?.status === 429
      const header = res?.headers.get('Retry-After')
      const delay = header
        ? Number.isFinite(+header)
          ? Number(header) * 1000
          : Date.parse(header) - Date.now()
        : 0
      if (retry === 3 || delay > 120000) {
        if (res?.status === 503)
          throw new UserError(
            `Gemini 서비스를 일시적으로 사용할 수 없습니다(HTTP 503). 총 ${retry + 1}회 시도했습니다. 잠시 후 다시 생성하세요.`,
          )
        throw new UserError(
          quota
            ? '요청 한도를 초과했습니다. 할당량을 확인하고 나중에 다시 시도하세요.'
            : res
              ? 'Google 서버 오류입니다. 잠시 후 다시 시도하세요.'
              : networkError,
        )
      }
      if (res?.status === 503) url = endpoint(FALLBACK_MODEL)
      await wait(Math.max(1000 * 2 ** retry, delay || 0), signal)
      continue
    }
    if ([401, 403].includes(res.status))
      throw new UserError('API 키와 모델 접근 권한을 확인하세요.')
    if (res.status === 400) throw new UserError('API 키나 요청 필드, 응답 스키마를 확인하세요.')
    if (!res.ok) throw new UserError('Gemini 요청이 실패했습니다. HTTP ' + res.status)
    const data: unknown = await res.json().catch(() => null)
    const measured = usage(data)
    if (measured) {
      job.inputTokens += measured.inputTokens
      job.outputTokens += measured.outputTokens
      job.reasoningTokens += measured.reasoningTokens
      job.measured++
    }
    signal.throwIfAborted()
    return validateResponse(data, source)
  }
}
