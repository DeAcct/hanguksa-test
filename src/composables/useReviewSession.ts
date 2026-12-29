import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { useApp } from '../stores/app'
import { practice, preview, rateCard, undo } from '../services/scheduler'
import type { Card, Review } from '../types/domain'

export function useReviewSession() {
  const app = useApp()
  const mode = ref<Review['mode']>('review')
  const remaining = ref<string[]>([]),
    finished = ref(0),
    last = shallowRef<Review>()
  const card = shallowRef<Card>()
  const choices = shallowRef<ReturnType<typeof preview>>([])
  const revealed = computed(() => choices.value.length > 0)
  const total = computed(() => remaining.value.length + finished.value)
  let started = Date.now()
  function next() {
    choices.value = []
    started = Date.now()
    card.value = undefined
    while (remaining.value.length) {
      const candidate = app.data.cards.find(
        (c) => c.id === remaining.value[0] && !c.archived && !c.needsReview,
      )
      if (candidate) {
        card.value = candidate
        break
      }
      remaining.value.shift()
    }
  }
  function start(m: Review['mode'] = 'review') {
    mode.value = m
    remaining.value = (
      m === 'practice' ? practice(app.data.cards, app.data.reviews, Date.now()) : app.plan.queue
    ).map((c) => c.id)
    finished.value = 0
    last.value = undefined
    next()
  }
  function reveal() {
    if (!card.value || revealed.value || app.busy) return
    choices.value = preview(card.value, app.settings.desiredRetention, Date.now())
  }
  async function rate(index: number) {
    const option = choices.value[index]
    if (!card.value || !option || app.busy) return
    const current = card.value
    const ok = await app.perform(async () => {
      last.value = await rateCard(current, option, mode.value, Math.max(0, option.now - started))
    })
    if (ok) {
      remaining.value.shift()
      finished.value++
    }
    next()
  }
  async function revert() {
    const review = last.value
    if (!review || app.busy) return
    if (await app.perform(() => undo(review.id), '마지막 평가를 취소했습니다.')) {
      remaining.value.unshift(review.cardId)
      last.value = undefined
      finished.value--
      next()
    }
  }
  function shortcuts(e: KeyboardEvent) {
    if (
      e.repeat ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.isComposing ||
      document.querySelector('dialog[open]')
    )
      return
    if (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))
      return
    if (e.code === 'Space' && !revealed.value && card.value) {
      if (e.target instanceof Element && e.target.closest('a,button:not(.flash)')) return
      e.preventDefault()
      reveal()
    }
    if (revealed.value && /^[1-4]$/.test(e.key)) {
      e.preventDefault()
      void rate(Number(e.key) - 1)
    }
  }
  onMounted(() => window.addEventListener('keydown', shortcuts))
  onUnmounted(() => window.removeEventListener('keydown', shortcuts))
  start()
  return { mode, finished, total, last, card, choices, revealed, start, reveal, rate, revert }
}
