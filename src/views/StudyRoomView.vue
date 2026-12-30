<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Layers, Keyboard, Play } from '@lucide/vue'
import { useStudyQueues, defaultStudyMethod, updatesSchedule } from '../composables/useStudySession'
import { studyModes, type StudyActivity } from '../types/domain'

const queues = useStudyQueues()
const router = useRouter()
const methods = {
  flip: { label: '카드 뒤집기', icon: Layers },
  type: { label: '직접 입력', icon: Keyboard },
}
const filters = {
  general: ['오늘의 학습', '오늘 복습할 카드와 새 카드'],
  focus: ['전체 카드', '학습 가능한 모든 카드'],
  weak: ['취약점 복습', '잘 외워지지 않는 카드'],
  delayed: ['장기기억 점검', '마지막 학습 후 24시간이 지난 카드'],
}
const method = ref<keyof typeof methods>('flip')
const filter = ref<StudyActivity>('general')

function begin() {
  const defaultMethod = defaultStudyMethod(filter.value)
  void router.push({
    name: studyModes[filter.value],
    query: method.value === defaultMethod ? {} : { method: method.value },
  })
}
</script>
<template>
  <RouterView v-if="$route.matched.length > 1" :key="$route.fullPath" />
  <template v-else>
    <header class="page-head">
      <h1>공부방</h1>
    </header>
    <form class="study-room study-options" @submit.prevent="begin">
      <fieldset>
        <legend>학습 방법</legend>
        <div class="study-methods">
          <label v-for="(option, key) in methods" :key="key">
            <input v-model="method" type="radio" name="method" :value="key" />
            <component :is="option.icon" aria-hidden="true" />
            {{ option.label }}
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend>학습할 카드</legend>
        <div class="study-filters">
          <label v-for="([label, hint], key) in filters" :key="key">
            <input
              v-model="filter"
              type="radio"
              name="filter"
              :value="key"
              :aria-labelledby="'filter-' + key"
              :aria-describedby="'hint-' + key"
            />
            <span>
              <strong :id="'filter-' + key">{{ label }}</strong>
              <small :id="'hint-' + key">{{ hint }}</small>
            </span>
            <span class="count">{{ queues[key].length }}장</span>
          </label>
        </div>
      </fieldset>
      <div>
        <p class="hint" aria-live="polite">
          {{
            updatesSchedule(filter)
              ? '평가에 따라 다음 복습 일정이 바뀌어요.'
              : '복습 일정은 그대로 두고 연습해요.'
          }}
        </p>
        <button class="primary" type="submit"><Play aria-hidden="true" />학습 시작</button>
      </div>
    </form>
  </template>
</template>

<style lang="scss" src="./StudyRoomView.scss"></style>
