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

<style scoped>
.switch-row {
  cursor: pointer;
}
.switch-row:has(:disabled) {
  cursor: not-allowed;
}
.switch-row button {
  position: relative;
  width: 44px;
  padding: 0;
  border: 0;
  background: transparent;
}
.switch-row button::before,
.switch-row button::after {
  content: '';
  position: absolute;
  border-radius: 99px;
}
.switch-row button::before {
  inset: 9px 0;
  background: var(--slate-9);
  transition: background-color 0.16s;
}
.switch-row button::after {
  left: 3px;
  width: 20px;
  height: 20px;
  background: white;
  transition: transform 0.16s var(--ease);
}
.switch-row [aria-checked='true']::before {
  background: var(--action);
}
.switch-row [aria-checked='true']::after {
  transform: translateX(18px);
}
.switch-row button:disabled {
  opacity: 0.5;
}
@media (forced-colors: active) {
  .switch-row button::before {
    outline: 1px solid ButtonText;
  }
  .switch-row button::after {
    background: ButtonText;
    forced-color-adjust: none;
  }
}
</style>
