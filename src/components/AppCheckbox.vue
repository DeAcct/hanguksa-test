<script setup lang="ts">
import { Check, Minus } from '@lucide/vue'

defineOptions({ inheritAttrs: false })
defineProps<{ indeterminate?: boolean }>()
const model = defineModel<boolean | string[]>({ required: true })
</script>

<template>
  <label class="checkbox" :class="{ standalone: !$slots.default }">
    <input v-bind="$attrs" v-model="model" type="checkbox" :indeterminate="indeterminate" />
    <span class="box" aria-hidden="true">
      <Minus v-if="indeterminate" />
      <Check v-else />
    </span>
    <slot />
  </label>
</template>

<style lang="scss" scoped src="./AppCheckbox.scss"></style>
