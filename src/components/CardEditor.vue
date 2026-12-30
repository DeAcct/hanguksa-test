<script setup lang="ts">
import { computed, ref } from 'vue'
import { Archive, ArchiveRestore, Check } from '@lucide/vue'
import { useApp } from '../stores/app'
import { saveCard } from '../services/generation'
import { ratings, type Card } from '../types/domain'
import { localTime } from '../services/time'
const props = defineProps<{ card: Card }>()
const emit = defineEmits<{ close: [] }>()
const app = useApp()
const draft = ref({ ...props.card })
const history = computed(() =>
  app.data.reviews
    .filter((r) => r.cardId === draft.value.id)
    .sort((a, b) => b.reviewedAt - a.reviewedAt),
)
const source = (id: string) => app.data.notes.find((n) => n.id === id)
const fields = { question: '질문', answer: '정답', explanation: '해설', evidence: '필기 근거' }
async function save(archive = false) {
  const c = archive
    ? { ...props.card, archived: !props.card.archived }
    : { ...draft.value, userEdited: true, needsReview: false }
  if (await app.perform(() => saveCard(c), '카드를 저장했습니다.')) emit('close')
}
</script>
<template>
  <form class="editor" @submit.prevent="save()">
    <div class="edit-grid">
      <div>
        <label v-for="(label, field) in fields" :key="field"
          >{{ label }}
          <textarea
            v-model="draft[field]"
            rows="2"
            required
            :maxlength="field === 'question' || field === 'answer' ? 2000 : 4096"
          />
        </label>
      </div>
      <div>
        <h3>출처와 필기 원문</h3>
        <div v-for="s of card.sourceSnapshots" :key="s.noteId" class="source">
          <strong>{{ source(s.noteId)?.relativePath }}</strong>
          <p
            v-if="['missing', 'denied'].includes(source(s.noteId)?.sourceStatus ?? '')"
            class="warning"
          >
            현재 원본에 접근할 수 없습니다.
          </p>
          <p v-if="s.contentHash !== source(s.noteId)?.contentHash" class="warning">
            필기가 바뀌었습니다. 근거를 다시 확인하세요.
          </p>
          <blockquote>{{ s.evidence }}</blockquote>
          <p class="original" tabindex="0">{{ source(s.noteId)?.normalizedContent }}</p>
        </div>
        <details>
          <summary>평가 이력 {{ history.length }}건</summary>
          <p v-for="r in history" :key="r.id">
            {{ localTime(r.reviewedAt) }}
            {{ r.mode === 'practice' ? '연습' : '' }} {{ ratings[r.rating - 1] }}
            {{ r.revertedAt ? '취소됨' : '' }}
          </p>
        </details>
      </div>
    </div>
    <div class="row">
      <button class="primary" :disabled="app.busy">
        <Check />{{ card.needsReview ? '저장하고 승인' : '수정 저장' }}
      </button>
      <button type="button" :disabled="app.busy" @click="save(true)">
        <ArchiveRestore v-if="card.archived" /><Archive v-else />{{
          card.archived ? '복원' : '보관'
        }}
      </button>
      <button type="button" class="ghost" @click="emit('close')">닫기</button>
    </div>
  </form>
</template>

<style lang="scss" scoped src="./CardEditor.scss"></style>
