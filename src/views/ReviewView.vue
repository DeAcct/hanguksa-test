<script setup lang="ts">
import { Undo2, CheckCircle2, Layers, Target } from '@lucide/vue'
import { useApp } from '../stores/app'
import { useReviewSession } from '../composables/useReviewSession'
import { dDay, interval, localTime } from '../services/time'
import { ratings } from '../types/domain'
import FlashCard from '../components/FlashCard.vue'
const app = useApp()
const { mode, finished, total, last, card, choices, revealed, start, rate, revert, reveal } =
  useReviewSession()
</script>
<template>
  <header class="page-head">
    <h1>{{ mode === 'practice' ? '시험 집중 연습' : '복습' }}</h1>
    <RouterLink class="button" to="/">{{ card ? '학습 중단' : '홈으로' }}</RouterLink>
  </header>
  <section class="review">
    <template v-if="card">
      <div class="between">
        <span>{{ card.category }}</span
        ><span>{{ finished + 1 }} / {{ total }}</span>
      </div>
      <progress :value="finished" :max="total" aria-label="복습 진행률" />
      <FlashCard :key="card.id" :card="card" :revealed="revealed" @reveal="reveal" />
      <div class="ratings">
        <button
          v-for="(label, index) in ratings"
          :key="label"
          :disabled="!revealed || app.busy"
          @click="rate(index)"
        >
          <span
            ><kbd>{{ index + 1 }}</kbd
            >{{ label }}</span
          >
          <small v-if="revealed && mode === 'review'">{{
            interval(choices[index]!.after.due - choices[index]!.now)
          }}</small>
        </button>
      </div>
    </template>
    <div v-else class="empty">
      <CheckCircle2 v-if="finished" /><Layers v-else />
      <h2>{{ finished ? finished + '장 학습을 마쳤어요' : '지금 복습할 카드가 없어요' }}</h2>
      <p v-if="app.plan.queue.length">{{ app.plan.queue.length }}장을 더 복습할 수 있습니다.</p>
      <p v-else-if="app.plan.next">
        다음 복습은 {{ localTime(app.plan.next, app.settings.timeZone) }}입니다.
      </p>
      <p v-else-if="app.plan.limited">일일 제한으로 {{ app.plan.limited }}장이 남아 있습니다.</p>
      <p v-else-if="!app.data.cards.length">보관함에서 필기를 가져와 첫 카드를 만들어 보세요.</p>
      <button v-if="app.plan.queue.length" class="primary" @click="start()">복습 시작</button>
      <RouterLink v-else to="/library" class="button primary">보관함 열기</RouterLink>
    </div>
    <div v-if="last" class="between">
      <span class="muted">{{
        last.mode === 'review'
          ? '다음 복습 ' + localTime(last.nextDueAt, app.settings.timeZone)
          : '연습 기록 저장됨'
      }}</span>
      <button class="ghost" :disabled="app.busy" @click="revert"><Undo2 />평가 취소</button>
    </div>
    <section class="practice" v-if="app.data.cards.some((c) => !c.archived && !c.needsReview)">
      <div>
        <h3>시험 집중 연습 {{ dDay(app.days) }}</h3>
        <p>오답과 기억이 희미해진 카드를 먼저 연습합니다. 복습 일정은 유지됩니다.</p>
      </div>
      <button :disabled="app.busy" @click="start(mode === 'review' ? 'practice' : 'review')">
        <Target />{{ mode === 'review' ? '자유 연습' : '정규 복습' }}
      </button>
    </section>
  </section>
</template>
