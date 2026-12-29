export function normalizeMarkdown(input: string) {
  const lines = input
    .normalize('NFC')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/^---[ \t]*\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*(?:\n|$)/, '')
    .replace(/%%[\s\S]*?%%|<!--[\s\S]*?-->/g, '')
    .split('\n')
  const result: string[] = []
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]!.trim()
    if (
      line.includes('|') &&
      /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? '') &&
      /복습|회차|학습일|수강일|완료일/.test(line)
    ) {
      while (lines[i + 1]?.includes('|')) i++
      continue
    }
    if (/^(?:[-*+]\s+)?\[[ xX/-]\].*(?:수강|완료|복습 일정|복습 기록|진도표)/.test(line)) continue
    line = line.replace(/^(?:[-*+]\s+)?\[[ xX/-]\]\s*/, '')
    if (
      /^(?:#{1,6}\s*)?(?:복습( 일정| 기록| 계획)?|진도(표| 관리)?|수강( 완료)?|학습 완료)\s*$|^(?:진도|수강일|수강 완료|복습일|다음 복습)\s*::?/.test(
        line,
      )
    )
      continue
    line = line
      .replace(/!\[\[.*?\]\]|!\[.*?\]\(.*?\)/g, '')
      .replace(/\[\[([^\]]+)\]\]/g, (_, inner: string) =>
        inner.split('|').at(-1)!.split('#').at(-1)!,
      )
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/(?:^|\s)\^[\w-]+\s*$/, '')
      .replace(/^(?:#{1,6}|>|[-*+])\s+/, '')
      .replace(/\*{1,3}|__|==|`+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (line && !/^[-|: ]+$/.test(line)) result.push(line)
  }
  return result.join('\n')
}

export async function sha256(value: string) {
  const data = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(data), (n) => n.toString(16).padStart(2, '0')).join('')
}
const clean = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ')
export const fingerprint = (question: string, answer: string) =>
  sha256(JSON.stringify([clean(question), clean(answer)]))

// Bound UTF-8 input well below the context limit. Preserve paragraphs and sentences where possible.
export function chunks(content: string, limit = 12000) {
  const result: string[] = []
  let rest = content
  while (rest.length > limit) {
    const section = rest.slice(0, limit)
    let end = section.lastIndexOf('\n')
    if (end < limit / 2) end = Math.max(section.lastIndexOf('. ') + 1, section.lastIndexOf(' '))
    if (end < limit / 2) end = limit - (/[\uD800-\uDBFF]$/.test(section) ? 1 : 0)
    result.push(rest.slice(0, end))
    rest = rest.slice(end).trimStart()
  }
  if (rest) result.push(rest)
  return result
}
