// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { test, expect } from 'vitest'
import WeeklyChart from '../../src/components/WeeklyChart.vue'

test('기록이 생겨도 일곱 날짜를 유지하고 최대 횟수에 맞춰 막대를 갱신한다', async () => {
  const days = Array.from('금토일월화수목', (weekday, i) => ({
    weekday,
    date: '2026-12-' + (25 + i),
    count: 0,
  }))
  const wrapper = mount(WeeklyChart, { props: { days, today: '2026-12-31', kind: '복습' } })
  const heights = () =>
    wrapper.findAll('.track div').map((bar) => (bar.element as HTMLElement).style.height)
  expect(heights()).toEqual(Array(7).fill('0%'))
  expect(wrapper.findAll('time [aria-hidden]').map((label) => label.text())).toEqual([
    '25',
    '26',
    '27',
    '28',
    '29',
    '30',
    '오늘',
  ])
  await wrapper.setProps({
    days: days.map((day, i) => ({ ...day, count: i === 0 ? 2 : i === 6 ? 4 : 0 })),
  })
  expect(heights()).toEqual(['50%', '0%', '0%', '0%', '0%', '0%', '100%'])
  expect(wrapper.get('[aria-current]').text()).toContain('4회 복습')
  await wrapper.setProps({ today: '2026-12-26', days, kind: '학습' })
  expect(wrapper.get('[aria-current]').text()).toContain('0회 학습')
  expect(wrapper.get('li:last-child > span').text()).toBe('–')
})
