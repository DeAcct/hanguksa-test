<script setup lang="ts">
defineProps<{ label: string }>()
const model = defineModel<string>({ required: true })
</script>

<template>
  <select v-model="model" class="app-select" :aria-label="label">
    <button type="button"><component :is="'selectedcontent'" /></button>
    <div class="sheet-heading" aria-hidden="true">{{ label }}</div>
    <slot />
  </select>
</template>

<style lang="scss" src="./AppSelect.scss"></style>
