<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  FileText,
  Search,
  SlidersHorizontal,
  ChevronDown,
  Layers,
  Sparkles,
  Square,
  FolderOpen,
} from '@lucide/vue'
import { useApp } from '../stores/app'
import { useCredentials } from '../stores/credentials'
import { pending } from '../services/generation'
import { typeNames, type Note } from '../types/domain'
import { localTime, reviewTime } from '../services/time'
import AppCheckbox from '../components/AppCheckbox.vue'
import AppBottomSheet from '../components/AppBottomSheet.vue'
import AppSelect from '../components/AppSelect.vue'
import CardEditor from '../components/CardEditor.vue'
import ImportControls from '../components/ImportControls.vue'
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
    return saved ? `${label} (${saved.total}개 구간 중 ${saved.completed}개 완료)` : label
  }
  return n.normalizedContent ? statuses[n.generationStatus] : '학습 본문 없음'
}
const selection = ref<string[]>([]),
  open = ref(''),
  q = ref('')
const desktopQuery = matchMedia('(min-width: 820px)')
const desktop = ref(desktopQuery.matches)
function updateLayout() {
  desktop.value = desktopQuery.matches
}
desktopQuery.addEventListener('change', updateLayout)
onUnmounted(() => desktopQuery.removeEventListener('change', updateLayout))

const defaults = { status: 'active', category: '', tag: '', type: '' }
const filters = ref({ ...defaults })
const draft = ref({ ...defaults })
const fields = computed(() => (desktop.value ? filters.value : draft.value))
const filtered = computed(() => {
  const { status, category, tag, type } = filters.value
  return status !== defaults.status || !!(category || tag || type)
})
const sheet = useTemplateRef<InstanceType<typeof AppBottomSheet>>('filterSheet')
function openFilters() {
  draft.value = { ...filters.value }
  sheet.value?.open()
}
function applyFilters() {
  filters.value = { ...draft.value }
  sheet.value?.close()
}
const noteGroups = computed(() => {
  const ready: Note[] = []
  const done: Note[] = []
  const unavailable: Note[] = []
  for (const note of app.studyNotes) {
    if (pending(note)) ready.push(note)
    else if (
      note.normalizedContent &&
      note.generatedHash === note.contentHash &&
      ['linked', 'imported'].includes(note.sourceStatus) &&
      !app.interrupted(note)
    )
      done.push(note)
    else unavailable.push(note)
  }
  return [
    { id: 'ready', title: '생성 대상', notes: ready },
    { id: 'done', title: '생성 완료', notes: done },
    { id: 'unavailable', title: '확인 필요', notes: unavailable },
  ] as const
})
const noteFilters = [
  { id: 'all', label: '전체' },
  { id: 'done', label: '생성 완료' },
  { id: 'ready', label: '미생성' },
  { id: 'unavailable', label: '확인 필요' },
] as const
const noteFilter = ref<(typeof noteFilters)[number]['id']>('all')
const visibleGroups = computed(() =>
  noteGroups.value.filter(
    (group) => group.notes.length && (noteFilter.value === 'all' || group.id === noteFilter.value),
  ),
)
const pendingNotes = computed(() => noteGroups.value[0].notes)
const selected = computed(() => pendingNotes.value.filter((n) => selection.value.includes(n.id)))
const allSelected = computed({
  get: () => selected.value.length === pendingNotes.value.length,
  set: (checked: boolean) => {
    selection.value = checked ? pendingNotes.value.map((n) => n.id) : []
  },
})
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
        (filters.value.status === 'archive'
          ? c.archived
          : !c.archived && (filters.value.status !== 'check' || c.needsReview)) &&
        (!filters.value.category || c.category === filters.value.category) &&
        (!filters.value.tag || c.tags.includes(filters.value.tag)) &&
        (!filters.value.type || c.type === filters.value.type) &&
        [c.keyword, c.question, c.answer, c.explanation, ...c.tags]
          .join(' ')
          .toLowerCase()
          .includes(q.value.trim().toLowerCase()),
    )
    .sort((a, b) => Number(b.needsReview) - Number(a.needsReview) || b.createdAt - a.createdAt),
)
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
  if (!app.requireApiKey()) return
  if (confirm(n.name + ' 필기를 Google에 다시 전송해 카드를 생성할까요? 기존 카드는 유지됩니다.'))
    void app.run([n], true)
}
</script>
<template>
  <header class="page-head">
    <h2>보관함</h2>
    <ImportControls />
  </header>
  <p v-if="app.syncError" class="warning sync-status">{{ app.syncError }}</p>
  <div class="tabs">
    <RouterLink to="/library" :class="{ chosen: !cardsView }"
      ><FileText />필기 {{ app.studyNotes.length }}</RouterLink
    >
    <RouterLink to="/library?view=cards" :class="{ chosen: cardsView }"
      ><Layers />카드 {{ cards.length }}</RouterLink
    >
    <div v-if="app.progress" class="generation">
      <span role="status">
        <strong class="loading">카드 생성 중</strong>
        <svg
          class="donut"
          viewBox="0 0 20 20"
          role="progressbar"
          aria-label="카드 생성 진행률"
          :aria-valuemax="app.progress.total"
          :aria-valuenow="app.progress.completed"
          :aria-valuetext="`${app.progress.total}개 파일 중 ${app.progress.completed}개 완료`"
        >
          <circle cx="10" cy="10" r="8" stroke="var(--border)" />
          <circle
            cx="10"
            cy="10"
            r="8"
            pathLength="100"
            stroke="var(--action)"
            stroke-dasharray="100"
            :stroke-dashoffset="100 * (1 - app.progress.completed / app.progress.total)"
          />
        </svg>
        <span class="filename" :title="app.progress.name">{{ app.progress.name }}</span>
      </span>
      <button class="text-action" @click="app.cancel"><Square aria-hidden="true" />중단</button>
    </div>
  </div>
  <div
    v-if="!cardsView && app.studyNotes.length"
    class="chip-group note-filters"
    role="group"
    aria-label="필기 상태"
  >
    <button
      v-for="option in noteFilters"
      :key="option.id"
      class="chip"
      type="button"
      :aria-pressed="noteFilter === option.id"
      @click="noteFilter = option.id"
    >
      {{ option.label }}
    </button>
  </div>
  <template v-if="!cardsView">
    <div v-if="!app.studyNotes.length" class="empty">
      <FolderOpen />
      <h3>아직 필기가 없어요</h3>
      <p>필기 파일을 가져오거나 강의 폴더를 선택하세요</p>
    </div>
    <div v-else class="note-list" role="group" aria-label="필기 목록">
      <p v-if="!visibleGroups.length" class="empty" role="status">
        이 상태에 해당하는 필기가 없어요
      </p>
      <template v-for="group in visibleGroups" :key="group.id">
        <section :aria-label="group.title">
          <h3 v-if="group.id !== 'ready' && noteFilter === 'all'">{{ group.title }}</h3>
          <div
            v-if="group.id === 'ready'"
            class="between note-actions"
            :class="{ selected: selected.length }"
          >
            <AppCheckbox v-model="allSelected" :indeterminate="selected.length > 0 && !allSelected">
              <span v-if="selected.length"
                >{{ selected.length }} / {{ pendingNotes.length }}개 선택됨</span
              >
              <span v-else>전체 선택</span>
            </AppCheckbox>
            <button
              v-if="selected.length"
              class="text-action"
              :disabled="app.generating || (key.present && !app.online)"
              @click="app.run(selected)"
            >
              <Sparkles aria-hidden="true" />
              <span v-if="app.generating" class="loading">카드 생성 중</span>
              <template v-else>{{ resuming ? '이어서 생성' : '카드 생성' }}</template>
            </button>
          </div>
          <div v-for="n in group.notes" :key="n.id" class="entry">
            <div class="entry-line">
              <AppCheckbox
                v-if="group.id === 'ready'"
                v-model="selection"
                :value="n.id"
                :aria-label="n.name + ' 선택'"
              />
              <FileText v-else class="note-icon" aria-hidden="true" />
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
              <p v-if="n.generatedAt">최근 생성 {{ localTime(n.generatedAt) }}</p>
              <p class="original" tabindex="0">
                {{ n.normalizedContent || '출제할 본문이 없어요' }}
              </p>
              <button
                v-if="
                  n.generatedHash === n.contentHash &&
                  ['linked', 'imported'].includes(n.sourceStatus)
                "
                :disabled="app.generating || (key.present && !app.online)"
                @click="regenerate(n)"
              >
                {{ app.interrupted(n) ? '이어서 생성' : '카드 다시 생성' }}
              </button>
            </div>
          </div>
        </section>
      </template>
    </div>
  </template>
  <template v-else-if="cards.length">
    <div class="card-tools">
      <label class="search"
        ><Search /><input
          id="search"
          v-model="q"
          placeholder="질문, 정답, 키워드 검색"
          aria-label="카드 검색"
          type="search"
      /></label>
      <component
        :is="desktop ? 'div' : AppBottomSheet"
        ref="filterSheet"
        :title="desktop ? undefined : '카드 필터'"
        class="filter-panel"
      >
        <div class="filters">
          <AppSelect v-model="fields.status" label="카드 상태">
            <option value="active">활성 카드</option>
            <option value="check">검토 필요 {{ flagged }}</option>
            <option value="archive">보관된 카드</option>
          </AppSelect>
          <AppSelect v-model="fields.category" label="시대">
            <option value="">모든 시대</option>
            <option v-for="v in categories" :key="v">{{ v }}</option>
          </AppSelect>
          <AppSelect v-model="fields.tag" label="태그">
            <option value="">모든 태그</option>
            <option v-for="v in tags" :key="v">{{ v }}</option>
          </AppSelect>
          <AppSelect v-model="fields.type" label="카드 유형">
            <option value="">모든 유형</option>
            <option v-for="(label, k) in typeNames" :key="k" :value="k">{{ label }}</option>
          </AppSelect>
        </div>
        <div v-if="!desktop" class="filter-actions">
          <button @click="draft = { ...defaults }">필터 초기화</button>
          <button class="primary" @click="applyFilters">적용</button>
        </div>
      </component>
    </div>
    <div class="between card-results">
      <strong aria-live="polite">카드 {{ results.length }}장</strong>
      <button v-if="desktop" class="ghost" @click="filters = { ...defaults }">필터 초기화</button>
      <button
        v-else
        class="icon"
        :class="{ filtered }"
        aria-haspopup="dialog"
        aria-label="필터 열기"
        @click="openFilters"
      >
        <SlidersHorizontal aria-hidden="true" />
      </button>
    </div>
    <p v-if="!results.length">조건에 맞는 카드가 없어요<br />필터나 검색어를 바꿔 보세요</p>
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
            {{ c.fsrs.reps ? ' / 다음 복습 ' + reviewTime(c.dueAt, app.now) : '' }}</small
          ></span
        >
        <ChevronDown />
      </button>
      <CardEditor v-if="open === c.id" :card="c" @close="close" />
    </div>
  </template>
  <div v-else class="empty">
    <Layers />
    <h3>아직 카드가 없어요</h3>
    <RouterLink to="/library">필기에서 카드 만들기</RouterLink>
  </div>
</template>

<style lang="scss" scoped src="./LibraryView.scss"></style>
