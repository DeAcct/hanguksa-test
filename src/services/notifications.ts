import { prefs, write } from '../db'
import { requireCurrent, type Preferences } from '../types/domain'
import { localTime } from './time'
export const permission = (): NotificationPermission | 'unsupported' =>
  typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
export async function notify() {
  requireCurrent(permission() === 'granted', '브라우저 설정에서 알림을 허용하세요.')
  const reg = await navigator.serviceWorker?.getRegistration()
  const options = {
    body: '오늘 복습할 카드를 확인하세요.',
    tag: 'recall-review',
    icon: import.meta.env.BASE_URL + 'icons/icon-192.png',
  }
  if (reg?.active && reg.showNotification) await reg.showNotification('Recall', options)
  else {
    const note = new Notification('Recall', options)
    note.onclick = () => {
      window.focus()
      location.hash = '/review'
      note.close()
    }
  }
}
export async function remind(s: Preferences, now: number) {
  if (!s.reminderEnabled || permission() !== 'granted') return
  const date = localTime(now, s.timeZone)
  const key = date.slice(0, 10) + ' ' + s.reminderTime
  if (key > date || s.lastReminder === key) return
  const claimed = await write(async (tx) => {
    const current = await prefs(tx)
    if (!current.reminderEnabled || current.lastReminder === key) return false
    await tx.objectStore('settings').put({ ...current, lastReminder: key })
    return true
  })
  if (claimed)
    try {
      await notify()
    } catch (error) {
      await write(async (tx) => {
        const current = await prefs(tx)
        if (current.lastReminder === key)
          await tx.objectStore('settings').put({ ...current, lastReminder: undefined })
      })
      throw error
    }
}
