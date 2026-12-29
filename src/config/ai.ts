import { z } from 'zod'
import { generatedSchema } from '../types/domain'
import prompt from './prompt.txt?raw'
export const MODEL_ID = 'gemini-helium'
export const endpoint =
  'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL_ID + ':generateContent'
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
