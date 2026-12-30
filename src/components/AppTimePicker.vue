<script setup lang="ts">
import { nextTick, ref, useId, useTemplateRef } from 'vue'
import { Clock } from '@lucide/vue'
import AppBottomSheet from './AppBottomSheet.vue'

const props = defineProps<{ id: string; label: string; modelValue: string; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [time: string] }>()
const sheet = useTemplateRef('sheet')
const columns = useTemplateRef('columns')
const group = useId()
const parts = ref<string[]>([])
const units = ['시', '분']
const digits = (value: number) => String(value).padStart(2, '0')

async function open() {
  parts.value = props.modelValue.split(':')
  await nextTick()
  sheet.value?.open()
  const selected = columns.value?.querySelectorAll<HTMLInputElement>('input:checked')
  selected?.forEach((input) => input.scrollIntoView({ block: 'center' }))
  selected?.[0]?.focus({ preventScroll: true })
}
function save() {
  emit('update:modelValue', parts.value.join(':'))
  sheet.value?.close()
}
</script>

<template>
  <button
    :id="id"
    type="button"
    class="time-field"
    :disabled="disabled"
    aria-haspopup="dialog"
    :aria-label="label + ' ' + modelValue"
    @click="open"
  >
    {{ modelValue }} <Clock />
  </button>
  <AppBottomSheet ref="sheet" :title="label">
    <p class="preview">{{ parts.join(':') }}</p>
    <div ref="columns" class="columns">
      <div v-for="(unit, index) in units" :key="unit" role="radiogroup" :aria-label="unit">
        <strong>{{ unit }}</strong>
        <div class="values">
          <label v-for="n in index === 0 ? 24 : 60" :key="n">
            <input
              v-model="parts[index]"
              type="radio"
              :name="group + unit"
              :value="digits(n - 1)"
              :aria-label="n - 1 + unit"
            />
            {{ digits(n - 1) }}
          </label>
        </div>
      </div>
    </div>
    <button type="button" class="primary save" @click="save">시간 저장</button>
  </AppBottomSheet>
</template>

<style lang="scss" scoped src="./AppTimePicker.scss"></style>
