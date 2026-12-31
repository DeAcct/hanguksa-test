<script setup lang="ts">
import { ref } from 'vue'
import { RotateCw } from '@lucide/vue'
import type { Card } from '../types/domain'
defineProps<{ card: Card; revealed: boolean; typed?: boolean; busy?: boolean }>()
const emit = defineEmits<{ reveal: [] }>()
const answer = ref('')
const normalize = (value: string) => value.normalize().replace(/\s/g, '').toLowerCase()
function skip() {
  answer.value = ''
  emit('reveal')
}
const drag = ref(0)
let origin: { id: number; x: number; y: number } | undefined
let skipClick = false
function down(e: PointerEvent) {
  if (!e.isPrimary || e.button !== 0) return
  origin = { id: e.pointerId, x: e.clientX, y: e.clientY }
  skipClick = false
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (e.pointerId !== origin?.id) return
  const dx = e.clientX - origin.x
  if (Math.abs(dx) > 10) skipClick = true
  drag.value = Math.max(-25, Math.min(dx * 0.14, 25))
}
function up(e: PointerEvent) {
  if (!origin || origin.id !== e.pointerId) return
  if (
    e.type === 'pointerup' &&
    Math.abs(e.clientX - origin.x) > 72 &&
    Math.abs(e.clientY - origin.y) < 48
  )
    emit('reveal')
  origin = undefined
  drag.value = 0
}
</script>
<template>
  <form
    v-if="typed && !revealed"
    class="solution recall-form"
    @submit.prevent="answer.trim() && emit('reveal')"
  >
    <h3 id="question">{{ card.question }}</h3>
    <label
      >내 답
      <input
        v-model="answer"
        aria-describedby="question"
        autocomplete="off"
        autocorrect="off"
        :spellcheck="false"
        maxlength="2000"
        placeholder="기억나는 답을 입력하세요"
      />
    </label>
    <div class="between">
      <button type="button" class="ghost" :disabled="busy" @click="skip">모르겠어요</button>
      <button class="primary" :disabled="busy || !answer.trim()">정답 확인</button>
    </div>
  </form>
  <button
    v-else-if="!revealed"
    class="flash"
    type="button"
    :style="{ transform: 'perspective(800px) rotateY(' + drag + 'deg)' }"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="up"
    @click="(!skipClick || $event.detail === 0) && emit('reveal')"
  >
    <strong>{{ card.question }}</strong>
    <span><RotateCw />정답 보기 <kbd>Space</kbd></span>
  </button>
  <article v-else class="solution" aria-live="polite">
    <p>{{ card.question }}</p>
    <template v-if="typed">
      <p class="answer-label">내 답</p>
      <p>{{ answer.trim() || '모르겠어요' }}</p>
      <small v-if="answer.trim()">{{
        normalize(answer) === normalize(card.answer)
          ? '정답과 일치해요'
          : '표현이 다르면 의미를 비교해 평가하세요'
      }}</small>
      <p class="answer-label">정답</p>
    </template>
    <h3>{{ card.answer }}</h3>
    <h4>해설</h4>
    <p>{{ card.explanation }}</p>
    <h4>필기 근거</h4>
    <blockquote>{{ card.evidence }}</blockquote>
  </article>
  <span class="sr" role="status">{{
    revealed ? '정답은 ' + card.answer + '. ' + card.explanation : ''
  }}</span>
</template>

<style lang="scss" scoped src="./FlashCard.scss"></style>
