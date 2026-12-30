<script setup lang="ts">
import { Undo2, CheckCircle2, Layers, ArrowLeft } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { useApp } from '../stores/app'
import { defaultStudyMethod, useStudySession, useStudyStatus } from '../composables/useStudySession'
import { interval, reviewTime } from '../services/time'
import { ratings, studyModes, type StudyActivity } from '../types/domain'
import FlashCard from '../components/FlashCard.vue'
const { activity } = defineProps<{ activity: StudyActivity }>()
const method = useRoute().query.method
const typed =
  (method === 'flip' || method === 'type' ? method : defaultStudyMethod(activity)) === 'type'
const app = useApp()
const status = useStudyStatus()
const router = useRouter()
function returnToList() {
  if (router.options.history.state.back === '/study-room') router.back()
  else void router.replace('/study-room')
}
const {
  queues,
  mode,
  finished,
  total,
  last,
  card,
  choices,
  revealed,
  start,
  rate,
  revert,
  reveal,
} = useStudySession(activity, typed)
</script>
<template>
  <header class="page-head">
    <h1>{{ studyModes[activity] }}</h1>
    <button @click="returnToList"><ArrowLeft />{{ card ? '학습 중단' : '공부방으로' }}</button>
  </header>
  <section class="study-room">
    <template v-if="card">
      <div class="between">
        <span>{{ card.category }}</span><span>{{ finished + 1 }} / {{ total }}</span>
      </div>
      <progress :value="finished" :max="total" aria-label="복습 진행률" />
      <FlashCard
        :key="card.id"
        :card="card"
        :typed="typed"
        :busy="app.busy"
        :revealed="revealed"
        @reveal="reveal"
      />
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
      <h2 v-if="finished">{{ finished }}장 학습을 마쳤어요</h2>
      <h2 v-else-if="activity === 'weak'">아직 취약점 복습에 해당하는 카드가 없어요</h2>
      <h2 v-else-if="activity === 'delayed'">지금 장기기억을 점검할 카드가 없어요</h2>
      <h2 v-else>{{ status.heading }}</h2>
      <p v-if="activity === 'general' && app.plan.queue.length">
        {{ app.plan.queue.length }}장을 더 복습할 수 있습니다.
      </p>
      <p v-else-if="activity === 'general'">{{ status.detail }}</p>
      <p v-else-if="!app.data.cards.length">보관함에서 필기를 가져와 첫 카드를 만들어 보세요.</p>
      <button v-if="queues[activity].length" :disabled="app.busy" class="primary" @click="start()">
        {{ mode === 'practice' ? '다시 연습' : '복습 시작' }}
      </button>
      <RouterLink v-else-if="activity === 'general'" :to="status.to" class="button primary">
        {{ status.action }}
      </RouterLink>
      <RouterLink v-else-if="!queues.focus.length" to="/library" class="button primary"
        >보관함 열기</RouterLink
      >
    </div>
    <div v-if="last" class="between">
      <span
        class="muted"
        v-if="
          activity !== 'general' || card || app.plan.limited || last.nextDueAt !== app.plan.next
        "
        >{{
          last.mode === 'review'
            ? '다음 복습 ' + reviewTime(last.nextDueAt, app.now)
            : '연습 기록 저장됨'
        }}</span
      >
      <button class="ghost" :disabled="app.busy" @click="revert"><Undo2 />평가 취소</button>
    </div>
  </section>
</template>

<style lang="scss" scoped src="./StudySessionView.scss"></style>
