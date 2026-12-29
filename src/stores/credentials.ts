import { computed, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import { requireCurrent } from '../types/domain'

// Keep the secret out of Pinia state, persistence plugins and action arguments.
export const useCredentials = defineStore('credentials', () => {
  const key = shallowRef('')
  function set(value: string) {
    const candidate = value.trim()
    requireCurrent(
      /^[A-Za-z0-9._-]{16,512}$/.test(candidate),
      '키 형식을 확인하세요. 복사한 키 전체를 입력해야 합니다.',
    )
    key.value = candidate
  }
  return {
    present: computed(() => !!key.value),
    session: {
      set,
      clear: () => {
        key.value = ''
      },
      read: () => key.value,
    },
  }
})
