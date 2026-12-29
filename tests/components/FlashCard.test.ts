// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { test, expect } from 'vitest'
import FlashCard from '../../src/components/FlashCard.vue'
import { generated } from '../fixtures/cards'
import type { Card } from '../../src/types/domain'
test('정답은 공개한 뒤에만 텍스트로 표시된다', async () => {
  const card = { ...generated, answer: '<img src=x onerror=alert(1)>' } as unknown as Card
  const wrapper = mount(FlashCard, { props: { card, revealed: false } })
  expect(wrapper.text()).not.toContain(card.answer)
  await wrapper.get('button').trigger('click')
  expect(wrapper.emitted('reveal')).toHaveLength(1)
  await wrapper.setProps({ revealed: true })
  expect(wrapper.text()).toContain(card.answer)
  expect(wrapper.find('img').exists()).toBe(false)
})
