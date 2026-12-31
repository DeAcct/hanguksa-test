<script setup lang="ts">
import { computed, ref } from 'vue'
import { useApp } from '../stores/app'
import { arc } from 'd3-shape'
import WeeklyChart from '../components/WeeklyChart.vue'
import AppCalendarMonth from '../components/AppCalendarMonth.vue'
import { monthDates, monthStart, shift } from '../services/time'
const app = useApp()
const stats = computed(() => app.stats)
const week = computed(() => {
  const monday = shift(app.today, -((new Date(app.today).getUTCDay() + 6) % 7))
  return Array.from('월화수목금토일', (weekday, index) => {
    const date = shift(monday, index)
    return { date, weekday, count: stats.value.activity.get(date) ?? 0 }
  })
})
const progress = computed(() => {
  let total = 0
  let learned = 0
  for (const group of stats.value.byCategory.values()) {
    total += group.count
    learned += group.learned
  }
  return { total, learned, percent: total ? Math.round((learned / total) * 100) : 0 }
})
const ring = arc<{ percent: number }>()
  .innerRadius(40)
  .outerRadius(50)
  .startAngle(0)
  .endAngle((d) => (d.percent / 100) * 2 * Math.PI)
const selected = ref('')
const start = computed(() => selected.value || monthStart(app.today))
const month = computed(() =>
  monthDates(start.value).map((date) => ({
    date,
    count: stats.value.activity.get(date) ?? 0,
  })),
)
</script>
<template>
  <header class="page-head">
    <h1>학습 성과</h1>
  </header>
  <section class="record">
    <div>
      <h2 v-if="stats.current">
        <strong>{{ stats.current }}</strong>일 연속 학습 중
      </h2>
      <h2 v-else-if="stats.studyDays">지금까지 {{ stats.studyDays }}일 학습했어요</h2>
      <h2 v-else>첫 학습을 시작해 보세요</h2>
      <p v-if="stats.first">첫 학습 {{ stats.first.replaceAll('-', '. ') }}</p>
      <p v-else>공부한 성과를 볼 수 있어요</p>
    </div>
    <WeeklyChart :days="week" :today="app.today" kind="학습" aria-label="이번 주 학습 기록" />
    <RouterLink
      v-if="!stats.studyDays"
      class="button primary"
      :to="app.data.cards.length ? '/study-room' : '/'"
      >{{ app.data.cards.length ? '공부방으로 가기' : '홈으로 가기' }}</RouterLink
    >
  </section>
  <div class="columns">
    <section>
      <AppCalendarMonth :start="start" @change="selected = $event">
        <div class="calendar">
          <span v-for="w in '일월화수목금토'" :key="w">{{ w }}</span>
          <time
            v-for="(d, i) in month"
            :key="d.date"
            :datetime="d.date"
            :style="{ gridColumnStart: i === 0 ? new Date(start).getUTCDay() + 1 : undefined }"
            :class="{ active: d.count, today: d.date === app.today }"
          >
            {{ i + 1 }}<span class="sr">일</span><b v-if="d.count">{{ d.count }}회</b>
          </time>
        </div>
      </AppCalendarMonth>
    </section>
    <div>
      <section v-if="stats.byCategory.size">
        <div class="coverage">
          <div>
            <h2>학습한 카드</h2>
            <strong>{{ progress.learned.toLocaleString('ko-KR') }}<small>장</small></strong>
            <p class="muted">
              전체 {{ progress.total.toLocaleString('ko-KR') }}장 중
              {{ (progress.total - progress.learned).toLocaleString('ko-KR') }}장 남음
            </p>
          </div>
          <div class="ring">
            <svg viewBox="-50 -50 100 100" aria-hidden="true">
              <circle r="45" fill="none" stroke="var(--slate-4)" stroke-width="10" />
              <path :d="ring(progress) ?? undefined" fill="var(--action)" />
            </svg>
            <b>{{ progress.percent }}%</b>
          </div>
        </div>
        <h2>시대별 진도</h2>
        <div class="category" v-for="[name, group] in stats.byCategory" :key="name">
          <div class="between">
            <strong>{{ name }}</strong><span>{{ group.learned }} / {{ group.count }}장</span>
          </div>
          <progress :aria-label="name" :value="group.learned" :max="group.count" />
        </div>
      </section>
      <section class="review">
        <h2>누적 학습 기록</h2>
        <div class="between">
          <span>학습한 날</span><strong>{{ stats.studyDays }}일</strong>
        </div>
        <div class="between">
          <span>최장 연속 학습</span><strong>{{ stats.longest }}일</strong>
        </div>
        <div class="between">
          <span>학습한 카드</span><strong>{{ stats.uniqueCards.toLocaleString('ko-KR') }}장</strong>
        </div>
        <div class="between">
          <span>복습</span><strong>{{ stats.total.toLocaleString('ko-KR') }}회</strong>
        </div>
        <div class="between">
          <span>자유 연습</span><strong>{{ stats.practice.toLocaleString('ko-KR') }}회</strong>
        </div>
      </section>
      <section class="review">
        <h2>복습 기록</h2>
        <div class="between">
          <span>추정 기억 유지율</span><strong>{{ stats.retention }}</strong>
        </div>
        <div class="between">
          <span>평균 응답 시간</span><strong>{{ stats.average }}</strong>
        </div>
        <div class="between">
          <span>‘다시’ 선택 비율</span><strong>{{ stats.accuracy }}</strong>
        </div>
        <details v-if="stats.repeated.length">
          <summary>‘다시’를 두 번 이상 선택한 카드 {{ stats.repeated.length }}장</summary>
          <p v-for="c in stats.repeated" :key="c.id">{{ c.question }}</p>
        </details>
      </section>
    </div>
  </div>
</template>
<style lang="scss" scoped src="./AchievementsView.scss"></style>
