<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ExternalLink, FolderOpen, CalendarDays, Bell, Monitor, Sun, Moon } from '@lucide/vue'
import { useApp } from '../stores/app'
import { useCredentials } from '../stores/credentials'
import { notify, permission } from '../services/notifications'
import { calendar } from '../services/calendar'
import { download } from '../services/backup'
import DataSettings from '../components/DataSettings.vue'
import Notice from '../components/Notice.vue'
const app = useApp(),
  keys = useCredentials(),
  route = useRoute()
const api = ref('')
const themes = [
  ['system', '시스템', Monitor],
  ['light', '라이트', Sun],
  ['dark', '다크', Moon],
] as const
const s = app.settings
const dailyNew = ref(s.dailyNewCardLimit),
  dailyReview = ref(s.dailyReviewLimit),
  retention = ref(Math.round(s.desiredRetention * 100))
const exam = ref(s.examDate),
  zone = ref(s.timeZone),
  until = ref(s.examDate),
  time = ref(s.reminderTime)
const zones = [
  ...new Set([
    'Asia/Seoul',
    s.timeZone,
    'UTC',
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(Intl.supportedValuesOf?.('timeZone') ?? []),
  ]),
]
const allowed = ref(permission())
const states = {
  granted: '허용됨',
  denied: '차단됨',
  default: '권한 요청 전',
  unsupported: '지원하지 않는 브라우저',
}
onMounted(() => {
  if (route.query.section === 'ai' || route.query.section === 'study')
    document.getElementById(route.query.section)?.scrollIntoView()
})
watch(
  () => app.settings.examDate,
  (v) => {
    exam.value = v
    until.value = v
  },
)
watch(
  () => app.settings.timeZone,
  (v) => (zone.value = v),
)
watch(
  () => app.settings.dailyNewCardLimit,
  (v) => (dailyNew.value = v),
)
watch(
  () => app.settings.dailyReviewLimit,
  (v) => (dailyReview.value = v),
)
watch(
  () => app.settings.desiredRetention,
  (v) => (retention.value = Math.round(v * 100)),
)
watch(
  () => app.settings.reminderTime,
  (v) => (time.value = v),
)
function setKey() {
  try {
    keys.session.set(api.value)
    api.value = ''
    app.tell('키 형식을 확인했습니다. 인증은 문제 생성 시 확인합니다.')
  } catch (e) {
    app.tell(app.failure(e), true)
  }
}
function clear() {
  app.cancel()
  keys.session.clear()
  api.value = ''
  app.tell('키를 삭제했습니다.')
}
function saveStudy() {
  void app.update({
    dailyNewCardLimit: dailyNew.value,
    dailyReviewLimit: dailyReview.value,
    desiredRetention: retention.value / 100,
    examDate: exam.value,
    timeZone: zone.value,
  })
}
async function enable() {
  allowed.value = await Notification.requestPermission()
  if (allowed.value === 'granted')
    await app.update({ reminderEnabled: true, reminderTime: time.value })
}
function ics() {
  void app.perform(async () =>
    download(
      'Recall.ics',
      calendar({ ...app.settings, reminderTime: time.value }, until.value),
      'text/calendar;charset=utf-8',
    ),
  )
}
</script>
<template>
  <header class="page-head"><h1>설정</h1></header>
  <div class="settings">
    <section class="setting" id="ai">
      <h2>Gemini API 키</h2>
      <p>
        카드 생성에는 Gemini Helium을 사용합니다. 503 오류가 발생하면 Gemini Hydrogen으로
        재시도합니다. 키는 새로고침하면 사라지며 브라우저 개발자 도구에서 보일 수 있습니다.
      </p>
      <form class="row" @submit.prevent="setKey">
        <input
          class="grow"
          v-model="api"
          type="password"
          aria-label="Gemini API 키"
          required
          autocomplete="off"
          spellcheck="false"
          :placeholder="keys.present ? '키가 입력되어 있습니다' : '개인 API 키 입력'"
        />
        <button class="primary">{{ keys.present ? '키 변경' : '키 확인' }}</button>
        <button type="button" v-if="keys.present" @click="clear">키 삭제</button>
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer"
          >키 발급 <ExternalLink
        /></a>
      </form>
      <Notice />
      <p class="hint">
        무료 한도와 유료 요금은 계정과 시점에 따라 달라집니다.
        <a href="https://aistudio.google.com/docs/pricing" target="_blank" rel="noreferrer"
          >요금표</a
        >
      </p>
    </section>
    <section class="setting">
      <h2>필기 폴더</h2>
      <p>
        {{ app.settings.folderHandle?.name || '연결한 폴더가 없습니다.' }} 강의 필기가 있는 폴더만
        선택하세요. 하위 폴더도 읽습니다.
      </p>
      <div class="row">
        <button v-if="app.canPick" @click="app.connect()">
          <FolderOpen />{{ app.settings.folderHandle ? '폴더 변경' : '폴더 연결' }}
        </button>
        <template v-if="app.settings.folderHandle">
          <button @click="app.sync(true)">권한 확인 및 동기화</button>
          <button @click="app.disconnect()">연결 해제</button>
        </template>
        <RouterLink class="button" to="/library">파일 직접 가져오기</RouterLink>
      </div>
      <p v-if="app.syncError" class="warning">{{ app.syncError }}</p>
      <label class="check"
        ><input
          type="checkbox"
          :disabled="!app.settings.folderHandle"
          :checked="app.settings.autoGenerateEnabled"
          @change="app.update({ autoGenerateEnabled: !app.settings.autoGenerateEnabled })"
        />연결 폴더의 새 필기와 변경된 필기를 Google로 자동 전송해 문제 생성</label
      >
      <small>앱이 열려 있고 키가 입력된 동안 동기화할 때 실행합니다.</small>
    </section>
    <form class="setting" id="study" @submit.prevent="saveStudy">
      <h2>학습 계획</h2>
      <div class="fields">
        <label
          >하루 신규 카드<input type="number" v-model.number="dailyNew" min="0" max="5000" required
        /></label>
        <label
          >하루 복습 제한<input
            type="number"
            v-model.number="dailyReview"
            min="0"
            max="10000"
            required
        /></label>
        <label
          >목표 기억 유지율 (%)<input
            type="number"
            v-model.number="retention"
            min="70"
            max="99"
            required
        /></label>
        <label>시험일<input type="date" v-model="exam" required /></label>
        <label
          >시간대<select v-model="zone">
            <option v-for="z in zones" :key="z">{{ z }}</option>
          </select></label
        >
      </div>
      <p class="hint">
        기억 유지율은 복습 시점을 계산하는 FSRS 목표입니다. 시험 점수를 예측하지 않습니다.
      </p>
      <button class="primary">학습 계획 저장</button>
    </form>
    <section class="setting">
      <h2>테마</h2>
      <div class="row">
        <button
          v-for="[value, label, icon] in themes"
          :key="value"
          :aria-pressed="app.settings.theme === value"
          @click="app.update({ theme: value })"
        >
          <component :is="icon" />{{ label }}
        </button>
      </div>
    </section>
    <section class="setting">
      <h2>복습 알림</h2>
      <p>
        브라우저 알림 {{ states[allowed] }}. 앱이 닫혀 있거나 백그라운드에 있으면 제시간에 알림이
        오지 않을 수 있습니다.
      </p>
      <div class="row">
        <button v-if="allowed === 'default'" @click="enable"><Bell />알림 허용</button>
        <template v-if="allowed === 'granted'">
          <label class="check"
            ><input
              type="checkbox"
              :checked="app.settings.reminderEnabled"
              @change="app.update({ reminderEnabled: !app.settings.reminderEnabled })"
            />매일 알림</label
          >
          <button @click="app.perform(notify)">테스트 알림</button>
        </template>
      </div>
      <div class="row bottom">
        <label>알림 시각<input type="time" v-model="time" required /></label>
        <button :disabled="!time" @click="app.update({ reminderTime: time })">시간 저장</button>
      </div>
      <div class="row bottom">
        <label>캘린더 종료일<input type="date" v-model="until" :min="app.today" /></label>
        <button :disabled="!time || !until" @click="ics"><CalendarDays />ICS 내보내기</button>
      </div>
      <p class="hint">
        내려받은 일정을 기기 캘린더로 가져오세요. 기기 알림 권한이 필요합니다. 일정은 자동으로
        바뀌지 않으며 다시 가져오면 중복될 수 있습니다.
      </p>
    </section>
    <DataSettings />
  </div>
</template>
