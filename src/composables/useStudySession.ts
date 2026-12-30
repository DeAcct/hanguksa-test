import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { reviewTime } from '../services/time'
import { useApp } from '../stores/app'
import { practiceQueues, preview, rateCard, undo } from '../services/scheduler'
import type { Card, Review, StudyActivity } from '../types/domain'

export function useStudyStatus() {
  const app = useApp()
  return computed(() => {
    const streak = app.stats.current
    const heading = streak ? `연속 ${streak}일째 학습 중이에요` : ''
    if (app.plan.limited)
      return {
        heading: heading || '오늘의 학습 한도에 도달했어요',
        detail: `일일 제한으로 ${app.plan.limited}장이 남아 있어요.`,
        action: '학습량 조정하기',
        to: '/settings?section=study',
      }
    if (app.plan.next)
      return {
        heading: heading || '다음 복습을 기다리는 중이에요',
        detail: `다음 복습은 ${reviewTime(app.plan.next, app.now)}예요.`,
        action: '집중 암기 연습하기',
        to: '/study-room/focus',
      }
    const flagged = app.data.cards.filter((c) => !c.archived && c.needsReview).length
    if (flagged)
      return {
        heading: heading || '검토할 카드가 있어요',
        detail: `카드 ${flagged}장을 검토하고 승인하면 복습할 수 있어요.`,
        action: '카드 검토하기',
        to: '/library?view=cards',
      }
    return {
      heading: heading || '복습 카드를 만들어 보세요',
      detail: '보관함에서 필기를 선택해 복습 카드를 만들 수 있어요.',
      action: '필기 보관함 열기',
      to: '/library',
    }
  })
}

export function useStudyQueues() {
  const app = useApp()
  return computed(() => practiceQueues(app.data.cards, app.data.reviews, app.plan.queue, app.now))
}

export function defaultStudyMethod(activity: StudyActivity) {
  return activity === 'general' ? 'flip' : 'type'
}

export function updatesSchedule(activity: StudyActivity) {
  return activity === 'general' || activity === 'delayed'
}

export function useStudySession(activity: StudyActivity, typed: boolean) {
  const app = useApp()
  const queues = useStudyQueues()
  const mode = updatesSchedule(activity) ? 'review' : 'practice'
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
  function start() {
    remaining.value = queues.value[activity].map((c) => c.id)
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
      last.value = await rateCard(current, option, mode, Math.max(0, option.now - started))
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
    if (!typed && e.code === 'Space' && !revealed.value && card.value) {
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
  return {
    queues,
    mode,
    finished,
    total,
    last,
    card,
    choices,
    revealed,
    start,
    reveal,
    rate,
    revert,
  }
}
