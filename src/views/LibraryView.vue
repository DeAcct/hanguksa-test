<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { FileText, Search, ChevronDown, Layers, Sparkles, Square, FolderOpen } from '@lucide/vue'
import { useApp } from '../stores/app'
import { useCredentials } from '../stores/credentials'
import { pending } from '../services/generation'
import { typeNames, type Note } from '../types/domain'
import { localTime } from '../services/time'
import CardEditor from '../components/CardEditor.vue'
import ImportControls from '../components/ImportControls.vue'
import Notice from '../components/Notice.vue'
const app = useApp(),
  key = useCredentials(),
  route = useRoute()
const cardsView = computed(() => route.query.view === 'cards')
const statuses = { new: '새 필기', changed: '내용 변경', failed: '생성 실패', done: '생성 완료' }
function status(n: Note) {
  if (n.sourceStatus === 'missing') return '원본 없음'
  if (n.sourceStatus === 'denied') return '권한 필요'
  const job = app.interrupted(n)
  if (job) {
    const label = job.status === 'cancelled' ? '생성 중단' : '생성 실패'
    const saved = job.checkpoint
    return saved ? `${label} · ${saved.total}개 구간 중 ${saved.completed}개 완료` : label
  }
  return n.normalizedContent ? statuses[n.generationStatus] : '학습 본문 없음'
}
const selection = ref<string[]>([]),
  open = ref(''),
  q = ref(''),
  category = ref(''),
  tag = ref(''),
  type = ref(''),
  filter = ref('active')
const pendingNotes = computed(() => app.studyNotes.filter(pending))
const selected = computed(() => pendingNotes.value.filter((n) => selection.value.includes(n.id)))
const resuming = computed(() => selected.value.some(app.interrupted))
watch(
  pendingNotes,
  (notes, previous) => {
    selection.value = notes
      .filter((n) => selection.value.includes(n.id) || !previous?.some((p) => p.id === n.id))
      .map((n) => n.id)
  },
  { immediate: true },
)
const cards = computed(() => app.data.cards)
const tags = computed(() => [...new Set(cards.value.flatMap((c) => c.tags))])
const categories = computed(() => [...new Set(cards.value.map((c) => c.category))])
const flagged = computed(() => cards.value.filter((c) => c.needsReview && !c.archived).length)
const results = computed(() =>
  cards.value
    .filter(
      (c) =>
        (filter.value === 'archive'
          ? c.archived
          : !c.archived && (filter.value !== 'check' || c.needsReview)) &&
        (!category.value || c.category === category.value) &&
        (!tag.value || c.tags.includes(tag.value)) &&
        (!type.value || c.type === type.value) &&
        [c.keyword, c.question, c.answer, c.explanation, ...c.tags]
          .join(' ')
          .toLowerCase()
          .includes(q.value.trim().toLowerCase()),
    )
    .sort((a, b) => Number(b.needsReview) - Number(a.needsReview) || b.createdAt - a.createdAt),
)
function reset() {
  q.value = ''
  category.value = ''
  tag.value = ''
  type.value = ''
  filter.value = 'active'
}
async function close() {
  const id = open.value
  open.value = ''
  await nextTick()
  ;(document.getElementById('item-' + id) ?? document.getElementById('search'))?.focus()
}
watch(results, (list) => {
  if (cardsView.value && open.value && !list.some((c) => c.id === open.value)) {
    if (app.busy) void close()
    else open.value = ''
  }
})
watch(cardsView, () => {
  open.value = ''
})
function regenerate(n: Note) {
  if (confirm(n.name + ' 필기를 Google에 다시 전송해 문제를 생성할까요? 기존 카드는 유지됩니다.'))
    void app.run([n], true)
}
</script>
<template>
  <header class="page-head">
    <h1>보관함</h1>
    <ImportControls />
  </header>
  <p class="muted">
    진도표는 파일명 끝을 .schedule.md로 지정하면 가져오지 않습니다. 원본은 그대로 두며 이미지와 진도
    기록은 출제에서 제외합니다.
  </p>
  <p v-if="app.syncError" class="warning">{{ app.syncError }}</p>
  <div class="tabs">
    <RouterLink to="/library" :class="{ chosen: !cardsView }"
      ><FileText />필기 {{ app.studyNotes.length }}</RouterLink
    >
    <RouterLink to="/library?view=cards" :class="{ chosen: cardsView }"
      ><Layers />카드 {{ cards.length }}</RouterLink
    >
  </div>
  <div v-if="app.generating" class="between banner" role="status">
    <span>생성 중 {{ app.progress }}</span
    ><button @click="app.cancel"><Square />중단</button>
  </div>
  <template v-if="!cardsView">
    <div v-if="!app.studyNotes.length" class="empty">
      <FolderOpen />
      <h2>아직 필기가 없습니다</h2>
      <p>위에서 필기 파일을 가져오거나 강의 폴더를 선택하세요.</p>
    </div>
    <template v-else>
      <div v-if="pendingNotes.length" class="between">
        <label class="check"
          ><input
            type="checkbox"
            :checked="selected.length === pendingNotes.length"
            @change="
              selection =
                selected.length === pendingNotes.length ? [] : pendingNotes.map((n) => n.id)
            "
          />생성 대상 {{ selected.length }} / {{ pendingNotes.length }}개</label
        >
        <button
          class="primary"
          :disabled="!selected.length || !key.present || app.generating || !app.online"
          @click="app.run(selected)"
        >
          <Sparkles />{{ resuming ? '이어서 생성' : '문제 생성' }}
        </button>
      </div>
      <p v-if="!key.present">
        <RouterLink to="/settings?section=ai">Gemini API 키 입력</RouterLink> 후 문제를 생성할 수
        있습니다.
      </p>
      <Notice />
      <div v-for="n in app.studyNotes" :key="n.id" class="entry">
        <div class="entry-line">
          <label class="select-note" v-if="pending(n)"
            ><input
              type="checkbox"
              v-model="selection"
              :value="n.id"
              :aria-label="n.name + ' 선택'"
          /></label>
          <button
            class="entry-button"
            :aria-expanded="open === n.id"
            @click="open = open === n.id ? '' : n.id"
          >
            <span
              ><strong>{{ n.relativePath }}</strong
              ><small
                >{{ status(n) }} / 카드
                {{ cards.filter((c) => c.noteIds.includes(n.id)).length }}장</small
              ></span
            ><ChevronDown />
          </button>
        </div>
        <div v-if="open === n.id" class="editor">
          <p v-if="n.generatedAt">
            최근 생성 {{ localTime(n.generatedAt, app.settings.timeZone) }}
          </p>
          <p class="original" tabindex="0">
            {{ n.normalizedContent || '출제할 본문이 없습니다.' }}
          </p>
          <button
            v-if="
              n.generatedHash === n.contentHash && ['linked', 'imported'].includes(n.sourceStatus)
            "
            :disabled="app.generating || !key.present || !app.online"
            @click="regenerate(n)"
          >
            {{ app.interrupted(n) ? '이어서 생성' : '문제 다시 생성' }}
          </button>
        </div>
      </div>
    </template>
  </template>
  <template v-else-if="cards.length">
    <div class="filters">
      <label class="search"
        ><Search /><input
          id="search"
          v-model="q"
          placeholder="질문, 정답, 키워드 검색"
          aria-label="카드 검색"
          type="search"
      /></label>
      <select v-model="filter" aria-label="카드 상태">
        <option value="active">활성 카드</option>
        <option value="check">검토 필요 {{ flagged }}</option>
        <option value="archive">보관된 카드</option>
      </select>
      <select v-model="category" aria-label="시대">
        <option value="">모든 시대</option>
        <option v-for="v in categories" :key="v">{{ v }}</option>
      </select>
      <select v-model="tag" aria-label="태그">
        <option value="">모든 태그</option>
        <option v-for="v in tags" :key="v">{{ v }}</option>
      </select>
      <select v-model="type" aria-label="문제 유형">
        <option value="">모든 유형</option>
        <option v-for="(label, k) in typeNames" :key="k" :value="k">{{ label }}</option>
      </select>
    </div>
    <div class="between">
      <p>카드 {{ results.length }}장</p>
      <button class="ghost" @click="reset">필터 초기화</button>
    </div>
    <p v-if="!results.length">조건에 맞는 카드가 없습니다. 필터나 검색어를 바꿔 보세요.</p>
    <div v-for="c in results" :key="c.id" class="entry">
      <button
        class="entry-button"
        :id="'item-' + c.id"
        :aria-expanded="open === c.id"
        @click="open = open === c.id ? '' : c.id"
      >
        <span
          ><strong>{{ c.question }}</strong
          ><small
            >{{ c.category }} / {{ typeNames[c.type] }} {{ c.needsReview ? ' / 검토 필요' : '' }}
            {{ c.userEdited ? ' / 직접 수정' : '' }}
            {{
              c.fsrs.reps ? ' / 다음 복습 ' + localTime(c.dueAt, app.settings.timeZone) : ''
            }}</small
          ></span
        >
        <ChevronDown />
      </button>
      <CardEditor v-if="open === c.id" :card="c" @close="close" />
    </div>
  </template>
  <div v-else class="empty">
    <Layers />
    <h2>아직 카드가 없습니다</h2>
    <RouterLink to="/library">필기에서 문제 만들기</RouterLink>
  </div>
</template>
