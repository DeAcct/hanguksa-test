<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { Download, Upload, Trash2 } from '@lucide/vue'
import { useApp } from '../stores/app'
import { useCredentials } from '../stores/credentials'
import { readBackup, restore, backup, conflicts, type Backup } from '../services/backup'
import { isStudyNote } from '../services/obsidian'
const app = useApp(),
  credentials = useCredentials()
const input = ref<HTMLInputElement>()
const incoming = shallowRef<Backup>()
const count = computed(() => (incoming.value ? conflicts(app.data, incoming.value) : 0))
const storage = navigator.storage
const capacity = ref('')
const persistent = ref(false)
const available = typeof storage?.persist === 'function'
async function estimate() {
  const bytes = await storage?.estimate?.()
  if (bytes?.quota)
    capacity.value =
      ((bytes.usage ?? 0) / 1048576).toFixed(1) +
      'MB 사용 / ' +
      Math.floor(bytes.quota / 1048576) +
      'MB'
  persistent.value = !!(await storage?.persisted?.())
}
onMounted(() => void estimate().catch(() => {}))
async function load(e: Event) {
  const el = e.target as HTMLInputElement
  const file = el.files?.[0]
  el.value = ''
  incoming.value = undefined
  if (file)
    await app.perform(async () => {
      incoming.value = await readBackup(file)
    })
}
async function apply(replace: boolean, reset = false) {
  const data = reset ? null : incoming.value
  if (data === undefined) return
  const revision = app.settings.revision
  const ok = await app.perform(async () => {
    if (replace) {
      if (
        !confirm(
          reset
            ? '기존 데이터를 백업하고 이 기기의 학습 기록을 모두 초기화할까요?'
            : '기존 데이터를 백업하고 선택한 파일로 전체 교체할까요?',
        )
      )
        return
      await backup()
    }
    await restore(data, replace, revision)
    if (reset) credentials.session.clear()
    app.tell(reset ? '데이터를 초기화했습니다.' : '백업을 복원했습니다.')
  })
  if (ok) incoming.value = undefined
}
async function persist() {
  await app.perform(async () => {
    persistent.value = await storage.persist()
    app.tell(
      persistent.value
        ? '영구 저장을 허용했습니다.'
        : '브라우저에서 영구 저장 요청을 허용하지 않았습니다.',
      !persistent.value,
    )
  })
}
</script>
<template>
  <section class="setting">
    <h2>백업과 저장소</h2>
    <div class="setting-row">
      <div>
        학습 데이터 백업
        <small>사이트 데이터를 지우기 전에 원문이 포함된 JSON 백업을 안전한 곳에 보관하세요.</small>
      </div>
      <div class="row">
        <button @click="app.perform(backup)"><Download />JSON 내보내기</button>
        <button @click="input?.click()"><Upload />JSON 가져오기</button>
        <input hidden type="file" ref="input" accept=".json,application/json" @change="load" />
      </div>
    </div>
    <div v-if="incoming" class="editor">
      <h3>복원할 데이터</h3>
      <p>
        필기 {{ incoming.notes.filter(isStudyNote).length }}개 / 카드 {{ incoming.cards.length }}장
        / 평가 기록 {{ incoming.reviews.length }}건
      </p>
      <p v-if="count" class="warning">
        충돌 {{ count }}건이 있어 병합할 수 없습니다. 기존 기록을 유지하려면 취소하세요.
      </p>
      <p>전체 교체 시 폴더를 다시 연결해야 합니다. 자동 생성은 해제됩니다.</p>
      <div class="row">
        <button :disabled="!!count || app.busy || app.generating" @click="apply(false)">
          병합
        </button>
        <button :disabled="app.busy || app.generating" @click="apply(true)">전체 교체</button>
        <button @click="incoming = undefined">취소</button>
      </div>
    </div>
    <div class="setting-row">
      <div>
        브라우저 저장소
        <small>데이터는 현재 기기와 브라우저에 저장됩니다.</small>
        <small v-if="capacity">{{ capacity }}</small>
      </div>
      <button v-if="available && !persistent" @click="persist">영구 저장 요청</button>
      <small v-if="persistent">영구 저장 허용됨</small>
    </div>
    <div class="setting-row">
      <div>이 기기의 학습 기록 초기화</div>
      <button
        class="danger ghost"
        :disabled="app.busy || app.generating"
        @click="apply(true, true)"
      >
        <Trash2 />데이터 초기화
      </button>
    </div>
  </section>
</template>
