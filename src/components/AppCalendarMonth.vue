<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { ChevronDown, ChevronLeft, ChevronRight } from '@lucide/vue'
import { monthStart } from '../services/time'

const props = defineProps<{ start: string; min?: string }>()
const emit = defineEmits<{ change: [start: string] }>()
const view = ref<'days' | 'years' | 'months'>('days')
const year = ref(0)
const first = ref(0)
const title = useTemplateRef('title')
const options = useTemplateRef('options')
const minYear = computed(() => Number(props.min?.slice(0, 4) ?? 1))
const selectedYear = computed(() => Number(props.start.slice(0, 4)))
const selectedMonth = computed(() => Number(props.start.slice(5, 7)))
const label = computed(() => {
  if (view.value === 'years') return first.value + '년 – ' + (first.value + 11) + '년'
  if (view.value === 'months') return year.value + '년'
  return props.start.slice(0, 4) + '년 ' + props.start.slice(5, 7) + '월'
})
const unit = computed(() => ({ days: '달', years: '12년', months: '해' })[view.value])
const atMin = computed(() => {
  if (view.value === 'years') return first.value <= minYear.value
  if (view.value === 'months') return year.value <= minYear.value
  return props.start <= (props.min ?? '0001-01-01')
})
const atMax = computed(() => {
  if (view.value === 'years') return first.value + 11 >= 9999
  if (view.value === 'months') return year.value >= 9999
  return props.start >= '9999-12-01'
})
function move(delta: number) {
  if (view.value === 'years') first.value = Math.max(1, Math.min(9988, first.value + delta * 12))
  else if (view.value === 'months') year.value += delta
  else emit('change', monthStart(props.start, delta))
}
function focusOption() {
  nextTick(() => {
    const buttons = options.value
    const target =
      buttons?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]:enabled') ??
      buttons?.querySelector<HTMLButtonElement>('button:enabled')
    target?.focus()
  })
}
function toggle() {
  if (view.value === 'years') return reset()
  if (view.value === 'days') year.value = selectedYear.value
  first.value = Math.max(1, Math.min(9988, year.value - 5))
  view.value = 'years'
  focusOption()
}
function chooseYear(value: number) {
  year.value = value
  view.value = 'months'
  focusOption()
}
function chooseMonth(value: number) {
  reset()
  title.value?.focus()
  emit('change', String(year.value).padStart(4, '0') + '-' + String(value).padStart(2, '0') + '-01')
}
function reset() {
  view.value = 'days'
}
function cancel(event: KeyboardEvent) {
  if (view.value === 'days') return
  event.preventDefault()
  reset()
  title.value?.focus()
}
defineExpose({ reset })
</script>
<template>
  <div class="calendar-month" @keydown.esc="cancel">
    <div class="month-nav">
      <button
        type="button"
        class="icon ghost"
        :aria-label="'이전 ' + unit"
        :disabled="atMin"
        @click="move(-1)"
      >
        <ChevronLeft />
      </button>
      <button
        ref="title"
        type="button"
        class="ghost month-title"
        :aria-expanded="view !== 'days'"
        @click="toggle"
      >
        <span aria-live="polite">{{ label }}</span><ChevronDown aria-hidden="true" />
      </button>
      <button
        type="button"
        class="icon ghost"
        :aria-label="'다음 ' + unit"
        :disabled="atMax"
        @click="move(1)"
      >
        <ChevronRight />
      </button>
    </div>
    <slot v-if="view === 'days'" />
    <div
      v-else
      ref="options"
      class="month-options"
      role="group"
      :aria-label="view === 'years' ? '연도 선택' : '월 선택'"
    >
      <template v-if="view === 'years'">
        <button
          v-for="n in 12"
          :key="first + n - 1"
          type="button"
          class="ghost"
          :aria-pressed="first + n - 1 === year"
          :disabled="first + n - 1 < minYear"
          @click="chooseYear(first + n - 1)"
        >
          {{ first + n - 1 }}년
        </button>
      </template>
      <template v-else>
        <button
          v-for="n in 12"
          :key="n"
          type="button"
          class="ghost"
          :aria-pressed="year === selectedYear && n === selectedMonth"
          :disabled="!!min && year === minYear && n < Number(min.slice(5, 7))"
          @click="chooseMonth(n)"
        >
          {{ n }}월
        </button>
      </template>
    </div>
  </div>
</template>
<style scoped lang="scss" src="./AppCalendarMonth.scss"></style>
