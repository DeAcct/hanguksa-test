<script setup lang="ts">
import { computed } from 'vue'
import {
  CalendarDays,
  CalendarClock,
  FolderOpen,
  Plus,
  Play,
  AlarmClock,
  Layers,
  Clock3,
  ChevronRight,
  BookOpenCheck,
  FolderSync,
  FileText,
  ChevronDown,
} from '@lucide/vue'
import { useApp } from '../stores/app'
import { dDay, localTime } from '../services/time'
import Landscape from '../components/Landscape.vue'
import ImportControls from '../components/ImportControls.vue'
const app = useApp()
const week = computed(() => app.stats.week)
const weekTotal = computed(() => week.value.reduce((sum, d) => sum + d.count, 0))
const max = computed(() => Math.max(1, ...week.value.map((d) => d.count)))
const date = computed(() =>
  new Date(app.now).toLocaleDateString('ko-KR', {
    dateStyle: 'full',
    timeZone: app.settings.timeZone,
  }),
)
const required = computed(() => Math.ceil(app.plan.fresh / Math.max(1, app.days)))
const items = computed(() => [
  { icon: Layers, label: '복습 가능', value: app.plan.queue.length },
  { icon: Clock3, label: '오늘 예정', value: app.plan.later },
  { icon: Plus, label: '신규 카드', value: app.plan.fresh },
  { icon: AlarmClock, label: '기한 초과', value: app.plan.overdue },
])
const empty = computed(() => !app.data.cards.length)
const noNotes = computed(() => !app.studyNotes.length)
</script>
<template>
  <header class="page-head">
    <h1>오늘의 학습</h1>
    <time class="date" :datetime="app.today"><CalendarDays />{{ date }}</time>
  </header>
  <section class="welcome" data-drawn>
    <Landscape />
    <div class="welcome-text">
      <template v-if="empty && noNotes">
        <h2>첫 필기를 가져오세요</h2>
        <p>강의 필기를 바탕으로 AI가 복습 카드를 만들어요.</p>
        <ImportControls compact />
      </template>
      <template v-else-if="empty">
        <h2>복습 카드를 만들어 보세요</h2>
        <p>가져온 필기 {{ app.studyNotes.length }}개에서 출제 범위를 선택하세요.</p>
        <RouterLink class="button primary" to="/library"><FileText />필기 확인하기</RouterLink>
      </template>
      <template v-else-if="app.plan.queue.length">
        <h2>지금 {{ app.plan.queue.length }}장을 복습할 수 있어요</h2>
        <p>오늘 {{ app.plan.done }}번 복습했습니다.</p>
        <RouterLink class="button primary" to="/review"><Play />복습 시작</RouterLink>
      </template>
      <template v-else>
        <h2>지금 복습할 카드가 없어요</h2>
        <p v-if="app.plan.next">
          다음 복습은 {{ localTime(app.plan.next, app.settings.timeZone) }}입니다.
        </p>
        <p v-else>보관함에서 검토가 필요한 카드를 확인하세요.</p>
        <RouterLink class="button primary" to="/library?view=cards">카드 확인하기</RouterLink>
      </template>
    </div>
  </section>
  <div class="metrics">
    <div v-for="item in items" :key="item.label">
      <span><component :is="item.icon" />{{ item.label }}</span
      ><strong>{{ item.value }}<small>장</small></strong>
    </div>
  </div>
  <p class="warning" v-if="app.plan.limited">
    일일 제한으로 {{ app.plan.limited }}장이 남아 있습니다.
    <RouterLink to="/settings">학습량 조정</RouterLink>
  </p>
  <div class="home-columns">
    <section class="week">
      <div class="between">
        <h2>최근 7일 학습량</h2>
        <span class="muted">총 {{ weekTotal }}회</span>
      </div>
      <ol class="week-strip" :class="{ 'empty-week': !weekTotal }" aria-label="날짜별 복습 횟수">
        <li v-for="d in week" :key="d.date" :class="{ today: d.date === app.today }">
          <template v-if="weekTotal">
            <div class="meter"><div :style="{ height: (100 * d.count) / max + '%' }"></div></div>
            <span>{{ d.count }}<span class="sr">회</span></span>
          </template>
          <time :datetime="d.date">{{ d.date === app.today ? '오늘' : d.weekday }}</time>
          <span v-if="!weekTotal" class="date-number"
            >{{ Number(d.date.slice(-2)) }}<span class="sr">일 복습 0회</span></span
          >
        </li>
      </ol>
      <p v-if="!weekTotal" class="week-empty-text">아직 복습 기록이 없습니다.</p>
    </section>
    <div class="connections">
      <RouterLink class="connection" to="/settings?section=study">
        <CalendarClock />
        <div>
          <h3>한국사능력검정시험</h3>
          <span>{{ app.settings.examDate.replaceAll('-', '. ') }}</span>
        </div>
        <strong>{{ dDay(app.days) }}</strong><ChevronRight />
      </RouterLink>
      <p
        v-if="required && app.days > 0"
        :class="{ warning: required > app.settings.dailyNewCardLimit }"
      >
        신규 {{ app.plan.fresh }}장을 마치려면 하루 {{ required }}장이 필요합니다.
      </p>
      <button
        v-if="!app.settings.folderHandle && app.canPick"
        class="connection"
        @click="app.connect()"
      >
        <FolderOpen />
        <div>
          <h3>필기 폴더 연결</h3>
          <span>Obsidian 폴더를 선택하세요</span>
        </div>
        <ChevronRight />
      </button>
      <RouterLink v-else class="connection" to="/library">
        <FolderSync />
        <div>
          <h3>{{ app.settings.folderHandle?.name ?? '필기 보관함' }}</h3>
          <span>{{ app.syncError || app.studyNotes.length + '개 필기' }}</span>
        </div>
        <ChevronRight />
      </RouterLink>
    </div>
  </div>
  <details v-if="app.data.cards.length || app.stats.calls" class="stats">
    <summary><BookOpenCheck />학습 통계와 API 사용량<ChevronDown /></summary>
    <p>전체 {{ app.data.cards.length }}장 중 학습한 카드 {{ app.stats.reviewed }}장</p>
    <p>
      오늘 {{ app.plan.done }}회 / 누적 {{ app.stats.total }}회 / 자유 연습
      {{ app.stats.practice }}회
    </p>
    <p>
      평균 응답 {{ app.stats.average }} / 다시 {{ app.stats.accuracy }} / FSRS 추정 기억 유지율
      {{ app.stats.retention }}
    </p>
    <p class="row">
      <span v-for="[key, value] of app.stats.byCategory" :key="key">{{ key }} {{ value }}장</span>
    </p>
    <details v-if="app.stats.repeated.length">
      <summary>반복 오답 {{ app.stats.repeated.length }}장</summary>
      <p v-for="c of app.stats.repeated" :key="c.id">{{ c.question }}</p>
    </details>
    <p>Gemini 요청 {{ app.stats.calls }}회 중 측정 {{ app.stats.measured }}회</p>
    <p v-if="app.stats.measured">
      입력 {{ app.stats.input }}토큰 / 추론 포함 출력 {{ app.stats.output }}토큰 / 유료 요율 추정
      ${{ app.stats.cost.toFixed(5) }} (실제 청구액과 다를 수 있습니다)
    </p>
  </details>
</template>
