import { z } from 'zod'
import { generatedSchema } from '../types/domain'
import prompt from './prompt.txt?raw'
export const PRIMARY_MODEL = 'gemini-helium'
export const FALLBACK_MODEL = 'gemini-4-hydrogen'
export const endpoint = (model: typeof PRIMARY_MODEL | typeof FALLBACK_MODEL) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
export const SYSTEM_PROMPT = prompt
const json = z.toJSONSchema(z.strictObject({ cards: z.array(generatedSchema) }), {
  target: 'draft-7',
})
// Send a portable subset, with the stricter length checks retained in Zod.
export const CARD_RESPONSE_SCHEMA = JSON.parse(
  JSON.stringify(json, (k, v) =>
    ['$schema', 'minLength', 'maxLength', 'maxItems'].includes(k) ? undefined : v,
  ),
)
