<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { CalendarDays } from '@lucide/vue'
import AppCalendarMonth from './AppCalendarMonth.vue'
import { monthDates, monthStart, shift } from '../services/time'
import AppBottomSheet from './AppBottomSheet.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ id: string; label: string; today: string; min?: string }>()
const model = defineModel<string>({ required: true })
const sheet = useTemplateRef('sheet')
const days = useTemplateRef('days')
const calendar = useTemplateRef('calendar')
const cursor = ref(props.today)
const weekdays = ['일', '월', '화', '수', '목', '금', '토']
const start = computed(() => monthStart(cursor.value))
const offset = computed(() => new Date(start.value).getUTCDay())
const month = computed(() =>
  new Date(start.value).toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }),
)
const dates = computed(() => monthDates(start.value))

function open() {
  calendar.value?.reset()
  sheet.value?.open()
  focusDay(model.value || props.today)
}
function focusDay(date: string) {
  cursor.value = props.min && date < props.min ? props.min : date
  nextTick(() => days.value?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus())
}
function showMonth(first: string) {
  const dates = monthDates(first)
  focusDay(dates[Math.min(dates.length, Number(cursor.value.slice(-2))) - 1]!)
}
function navigate(event: KeyboardEvent) {
  const weekday = new Date(cursor.value).getUTCDay()
  const steps: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7,
    Home: -weekday,
    End: 6 - weekday,
  }
  if (event.key === 'PageUp' || event.key === 'PageDown') {
    showMonth(
      monthStart(start.value, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1)),
    )
  } else if (event.key in steps) {
    const date = shift(cursor.value, steps[event.key]!)
    if (date >= '0001-01-01' && date <= '9999-12-31') focusDay(date)
  } else return
  event.preventDefault()
}
function choose(date: string) {
  model.value = date
  sheet.value?.close()
}
</script>

<template>
  <div class="date-field">
    <input
      v-bind="$attrs"
      :id="id"
      v-model="model"
      type="date"
      :min="min"
      @click.prevent="open"
      @keydown.alt.down.prevent="open"
      @keydown.space.prevent="open"
    />
    <button
      class="trigger icon ghost"
      type="button"
      @click="open"
      :aria-label="label + ' 달력 열기'"
      aria-haspopup="dialog"
    >
      <CalendarDays />
    </button>
    <AppBottomSheet ref="sheet" :title="label + ' 선택'" class="calendar-panel">
      <AppCalendarMonth ref="calendar" :start="start" :min="min" @change="showMonth">
        <div ref="days" class="days" @keydown="navigate">
          <span v-for="name in weekdays" :key="name" aria-hidden="true">{{ name }}</span>
          <button
            v-for="(date, index) in dates"
            :key="date"
            type="button"
            :class="date === model ? 'primary' : 'ghost'"
            :style="index === 0 ? { gridColumnStart: offset + 1 } : undefined"
            :tabindex="date === cursor ? 0 : -1"
            :aria-label="
              month + ' ' + (index + 1) + '일 ' + weekdays[(offset + index) % 7] + '요일'
            "
            :aria-current="date === today ? 'date' : undefined"
            :aria-pressed="date === model"
            :disabled="!!min && date < min"
            @click="choose(date)"
          >
            {{ index + 1 }}
          </button>
        </div>
        <div class="actions">
          <button type="button" class="ghost" @click="choose('')">지우기</button>
          <button
            type="button"
            class="ghost"
            :disabled="!!min && today < min"
            @click="choose(today)"
          >
            오늘
          </button>
        </div>
      </AppCalendarMonth>
    </AppBottomSheet>
  </div>
</template>

<style lang="scss" scoped src="./AppDatePicker.scss"></style>
