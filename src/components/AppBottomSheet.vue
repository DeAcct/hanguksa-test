<script setup lang="ts">
import { useId, useTemplateRef } from 'vue'
import { X } from '@lucide/vue'

defineProps<{ title: string }>()
const titleId = useId()
const dialog = useTemplateRef('dialog')
function open() {
  dialog.value?.showModal()
}
function close() {
  dialog.value?.close()
}
defineExpose({ open, close })
</script>

<template>
  <dialog ref="dialog" class="bottom-sheet" closedby="any" :aria-labelledby="titleId">
    <div class="sheet-heading">
      <h2 :id="titleId">{{ title }}</h2>
      <button type="button" class="icon ghost" aria-label="닫기" @click="close"><X /></button>
    </div>
    <slot />
  </dialog>
</template>

<style lang="scss" scoped src="./AppBottomSheet.scss"></style>
