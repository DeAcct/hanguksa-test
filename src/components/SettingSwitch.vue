<script setup lang="ts">
import { useId } from 'vue'

defineProps<{ label: string; checked: boolean; disabled?: boolean }>()
defineEmits<{ change: [checked: boolean] }>()
const description = useId()
</script>

<template>
  <label class="setting-row switch-row">
    <span>
      {{ label }}
      <small :id="description"><slot /></small>
    </span>
    <button
      type="button"
      role="switch"
      :aria-label="label"
      :aria-describedby="description"
      :aria-checked="checked"
      :disabled="disabled"
      @click="$emit('change', !checked)"
    ></button>
  </label>
</template>

<style lang="scss" scoped src="./SettingSwitch.scss"></style>
