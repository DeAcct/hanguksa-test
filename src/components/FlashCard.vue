<script setup lang="ts">
import { ref } from 'vue'
import { RotateCw } from '@lucide/vue'
import type { Card } from '../types/domain'
defineProps<{ card: Card; revealed: boolean }>()
const emit = defineEmits<{ reveal: [] }>()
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
  <button
    v-if="!revealed"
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
    <h2>{{ card.answer }}</h2>
    <h3>해설</h3>
    <p>{{ card.explanation }}</p>
    <h3>필기 근거</h3>
    <blockquote>{{ card.evidence }}</blockquote>
  </article>
  <span class="sr" role="status">{{
    revealed ? '정답은 ' + card.answer + '. ' + card.explanation : ''
  }}</span>
</template>
