export const generated = {
  keyword: '주몽',
  question: '고구려를 세운 인물은 누구인가?',
  answer: '주몽',
  explanation: '주몽은 고구려를 건국했다.',
  evidence: '고구려를 세운 인물은 주몽이다.',
  category: '고대',
  tags: ['인물'],
  type: 'recall',
  difficulty: 1,
  needsReview: false,
}
export function response(cards: unknown[] = [generated]) {
  const value = JSON.stringify({ cards })
  return {
    candidates: [
      {
        finishReason: 'STOP',
        content: {
          parts: [
            { thought: true, text: 'ignore' },
            { text: value.slice(0, 4) },
            { text: value.slice(4) },
          ],
        },
      },
    ],
    usageMetadata: {
      promptTokenCount: 100,
      candidatesTokenCount: 30,
      thoughtsTokenCount: 20,
      totalTokenCount: 150,
    },
  }
}
