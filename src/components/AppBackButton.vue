<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const { returnTo, back } = router.options.history.state
const target = typeof returnTo === 'string' ? router.resolve(returnTo) : undefined

function goBack() {
  if (!target) return
  if (back === target.fullPath) router.back()
  else void router.replace(target.fullPath)
}
</script>

<template>
  <button
    v-if="target"
    type="button"
    class="icon ghost"
    :aria-label="target.name ? `${String(target.name)}으로 돌아가기` : '뒤로 가기'"
    @click="goBack"
  >
    <ArrowLeft aria-hidden="true" />
  </button>
</template>
