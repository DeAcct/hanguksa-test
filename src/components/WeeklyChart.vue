<script setup lang="ts">
import { computed } from 'vue'
import { scaleLinear } from 'd3-scale'

const props = defineProps<{
  days: { date: string; count: number; weekday: string }[]
  today: string
  kind: '복습' | '학습'
}>()
const height = computed(() =>
  scaleLinear()
    .domain([0, Math.max(1, ...props.days.map((day) => day.count))])
    .range([0, 100]),
)
</script>

<template>
  <ol class="weekly-chart">
    <li v-for="day in days" :key="day.date" :aria-current="day.date === today ? 'date' : undefined">
      <span class="count" aria-hidden="true">{{ day.date > today ? '–' : day.count }}</span>
      <div class="track" :class="{ zero: !day.count }" aria-hidden="true">
        <div :style="{ height: height(day.count) + '%' }"></div>
      </div>
      <time :datetime="day.date">
        <span aria-hidden="true">{{
          day.date === today ? '오늘' : Number(day.date.slice(-2))
        }}</span>
        <span class="sr"
          >{{ Number(day.date.slice(5, 7)) }}월 {{ Number(day.date.slice(-2)) }}일
          {{ day.weekday }}요일</span
        >
      </time>
      <span v-if="day.date <= today" class="sr">{{ day.count }}회 {{ kind }}</span>
    </li>
  </ol>
</template>

<style scoped lang="scss">
.weekly-chart {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
  padding: 0;
  margin: 0;
  list-style: none;
  --plot-height: 84px;
  --label-height: 24px;
  --row-gap: 9px;
  position: relative;
  isolation: isolate;
  &::before {
    content: '';
    position: absolute;
    inset: auto 0 calc(var(--label-height) + var(--row-gap));
    height: var(--plot-height);
    z-index: -1;
    border-bottom: 1px solid var(--border);
    background: repeating-linear-gradient(
      to bottom,
      var(--slate-3) 0 1px,
      transparent 1px calc(var(--plot-height) / 3)
    );
  }
  font-size: 0.8125rem;
  color: var(--muted);
}
li {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: end;
  gap: var(--row-gap);
}
.count {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ink);
}
time {
  line-height: var(--label-height);
  text-align: center;
}
[aria-current] {
  .count {
    color: var(--accent);
  }
  time {
    width: min(100%, 40px);
    border-radius: 12px;
    background: var(--indigo-4);
    color: var(--accent);
    font-weight: 650;
  }
  .track div,
  .track.zero::before {
    background: var(--action);
  }
}
.track {
  display: flex;
  align-items: end;
  height: var(--plot-height);
  width: min(58%, 30px);
  border-radius: 6px 6px 0 0;
  &.zero div {
    display: none;
  }
  &.zero::before {
    content: '';
    width: 100%;
    height: 3px;
    border-radius: 2px;
    background: var(--slate-7);
  }
  div {
    width: 100%;
    border-radius: inherit;
    background: var(--indigo-8);
    min-height: 2px;
  }
}
</style>
