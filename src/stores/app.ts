import { defineStore } from 'pinia'
import type { RouteLocationRaw } from 'vue-router'
import { computed, ref, shallowRef, watch, watchEffect } from 'vue'
import { observeChanges, prefs, snapshot, write, type Data } from '../db'
import {
  defaults,
  requireCurrent,
  settingsSchema,
  UserError,
  type Note,
  type Settings,
} from '../types/domain'
import { studyPlan } from '../services/scheduler'
import { generate, pending, recoverInterrupted } from '../services/generation'
import { changeFolder, ingest, isStudyNote, syncFolder } from '../services/obsidian'
import { watchFolder } from '../services/folderWatch'
import { remind } from '../services/notifications'
import { statistics } from '../services/statistics'
import { day, countdown } from '../services/time'
import { useCredentials } from './credentials'

type MessageAction = { label: string; to: RouteLocationRaw }

export const useApp = defineStore('app', () => {
  const data = shallowRef<Data>({
    cards: [],
    notes: [],
    reviews: [],
    generationJobs: [],
    settings: defaults,
  })
  const settings = computed(() => data.value.settings)
  const studyNotes = computed(() => data.value.notes.filter(isStudyNote))
  const latestJobs = computed(() => {
    const jobs = new Map<string, Data['generationJobs'][number]>()
    for (const job of data.value.generationJobs) {
      const previous = jobs.get(job.noteId)
      if (!previous || previous.createdAt < job.createdAt) jobs.set(job.noteId, job)
    }
    return jobs
  })
  function interrupted(note: Note) {
    const job = latestJobs.value.get(note.id)
    if (
      job?.contentHash === note.contentHash &&
      (job.status === 'failed' || job.status === 'cancelled')
    )
      return job
  }
  const ready = ref(false),
    online = ref(navigator.onLine),
    now = ref(Date.now()),
    busy = ref(false)
  const messageAction = shallowRef<MessageAction>()
  const message = ref(''),
    error = ref(false),
    syncError = ref(''),
    syncing = ref(false)
  const credentials = useCredentials()
  const progress = ref<{ name: string; completed: number; total: number }>(),
    generating = computed(() => !!progress.value)
  const today = computed(() => day(now.value))
  const days = computed(() => countdown(settings.value.examDate, today.value))
  const plan = computed(() =>
    studyPlan(data.value.cards, data.value.reviews, settings.value, now.value),
  )
  const stats = computed(() => statistics(data.value, now.value))
  const canPick = typeof window.showDirectoryPicker === 'function'
  const canUpload = 'webkitdirectory' in document.createElement('input')
  const system = matchMedia('(prefers-color-scheme: dark)')
  const darkSystem = ref(system.matches)
  system.addEventListener('change', (e) => (darkSystem.value = e.matches))
  const dark = computed(
    () =>
      settings.value.theme === 'dark' || (settings.value.theme === 'system' && darkSystem.value),
  )
  watchEffect(() => document.documentElement.classList.toggle('dark', dark.value))
  let timer = 0,
    version = 0
  let controller: AbortController | undefined
  function tell(text: string, isError = false, action?: MessageAction) {
    clearTimeout(timer)
    messageAction.value = action
    message.value = text
    error.value = isError
    if (!isError) timer = window.setTimeout(() => (message.value = ''), 4500)
  }
  function failure(e: unknown) {
    if (e instanceof UserError) return e.message
    if (e instanceof DOMException && e.name === 'QuotaExceededError')
      return '저장 공간이 부족해요\n백업 후 여유 공간을 확보하세요'
    if (e instanceof DOMException && e.name === 'NotAllowedError')
      return '접근 권한이 없어요\n브라우저 설정을 확인하거나 직접 가져오세요'
    return '작업을 완료하지 못했어요\n파일 형식과 브라우저 저장 권한을 확인하세요'
  }
  async function refresh() {
    const v = ++version
    const next = await snapshot()
    if (v === version) {
      data.value = next
      now.value = Date.now()
    }
  }
  async function perform(action: () => Promise<unknown>, success?: string) {
    if (busy.value) return false
    busy.value = true
    try {
      await action()
      await refresh()
      if (success) tell(success)
      return true
    } catch (e) {
      await refresh().catch(() => {})
      if (!(e instanceof DOMException && e.name === 'AbortError')) tell(failure(e), true)
      return false
    } finally {
      busy.value = false
    }
  }
  async function update(patch: Partial<Settings>) {
    return perform(() =>
      write(async (tx) => {
        const latest = await prefs(tx)
        for (const k of Object.keys(patch) as (keyof Settings)[])
          requireCurrent(settings.value[k] === latest[k])
        const parsed = settingsSchema.safeParse(
          Object.fromEntries(
            Object.keys(settingsSchema.shape).map((key) => [
              key,
              patch[key as keyof Settings] ?? latest[key as keyof Settings],
            ]),
          ),
        )
        requireCurrent(parsed.success, '학습량과 날짜 설정을 확인하세요')
        await tx.objectStore('settings').put({ ...latest, ...parsed.data })
      }),
    )
  }
  async function importFiles(files: File[]) {
    return perform(async () => {
      const changed = await ingest(
        files.map((file) => ({ path: file.webkitRelativePath || file.name, file })),
        data.value.notes,
      )
      tell(changed ? changed + '개 필기를 반영했어요' : '변경된 필기가 없어요')
    })
  }
  function requireApiKey() {
    if (credentials.present) return true
    tell('카드 생성에 Gemini API 키가 필요해요', true, {
      label: '설정으로',
      to: { path: '/settings', query: { section: 'ai' }, state: { returnTo: '/library' } },
    })
    return false
  }
  async function run(notes: Note[], force = false, auto = false) {
    if (controller || !notes.length) return
    if (!requireApiKey()) return
    if (!online.value) return tell('오프라인이에요\n연결 후 생성하세요', true)
    controller = new AbortController()
    let count = 0,
      complete = 0
    try {
      for (const note of notes) {
        if (auto && (document.hidden || !settings.value.autoGenerateEnabled)) break
        progress.value = { name: note.name, completed: complete, total: notes.length }
        count += await generate(note, credentials.session.read(), controller.signal, force, auto)
        complete++
        progress.value.completed = complete
        await refresh()
      }
      tell(complete + '개 필기에서 카드 ' + count + '장을 확인했어요')
    } catch (e) {
      tell(
        controller.signal.aborted
          ? '생성을 중단했어요\n보관함에서 이어서 생성할 수 있어요'
          : failure(e),
        !controller.signal.aborted,
      )
    } finally {
      controller = undefined
      progress.value = undefined
      await refresh()
    }
  }
  function cancel() {
    controller?.abort()
  }
  const folderPermission = ref<PermissionState>()
  const requestingRead = ref(false)
  let permissionCheck = 0
  async function checkFolderPermission(request = false) {
    const { folderHandle, folderId } = settings.value
    if (!folderHandle || requestingRead.value) return
    const check = ++permissionCheck
    requestingRead.value = request
    try {
      const state = request
        ? await folderHandle.requestPermission({ mode: 'read' })
        : await folderHandle.queryPermission({ mode: 'read' })
      if (check !== permissionCheck || folderId !== settings.value.folderId) return
      folderPermission.value = state
      if (request && state === 'denied')
        tell('브라우저 설정에서 폴더 읽기 권한을 허용하세요', true)
    } catch (e) {
      if (check !== permissionCheck) return
      folderPermission.value = 'prompt'
      if (request) tell(failure(e), true)
    } finally {
      if (check === permissionCheck) requestingRead.value = false
    }
  }
  watch(
    () => ready.value && settings.value.folderId,
    (folderId, _, onCleanup) => {
      permissionCheck++
      requestingRead.value = false
      folderPermission.value = undefined
      syncError.value = ''
      if (!folderId) return
      const check = () => {
        if (!document.hidden) void checkFolderPermission()
      }
      check()
      window.addEventListener('focus', check)
      document.addEventListener('visibilitychange', check)
      onCleanup(() => {
        window.removeEventListener('focus', check)
        document.removeEventListener('visibilitychange', check)
      })
    },
  )
  watch(
    () => folderPermission.value === 'granted' && settings.value.folderId,
    (folderId, _, onCleanup) => {
      const handle = settings.value.folderHandle
      if (folderId && handle) onCleanup(watchFolder(handle, () => sync(false)))
    },
  )
  let syncPending = false
  async function sync(manual = true) {
    const { folderId, folderHandle } = settings.value
    if (!folderHandle || (!manual && document.hidden)) return
    if (syncing.value) {
      syncPending = true
      return
    }
    if (manual && folderPermission.value !== 'granted') {
      await checkFolderPermission(true)
      return
    }
    syncing.value = true
    try {
      const changed = await syncFolder(settings.value, data.value.notes)
      if (folderId !== settings.value.folderId) return
      syncError.value = ''
      await refresh()
      if (folderId !== settings.value.folderId) return
      if (manual)
        tell(changed ? changed + '개 필기를 반영했어요' : '폴더의 최신 상태를 확인했어요')
      if (
        credentials.present &&
        settings.value.autoGenerateEnabled &&
        online.value &&
        !document.hidden
      )
        void run(
          data.value.notes.filter(
            (n) =>
              n.sourceStatus === 'linked' &&
              pending(n) &&
              n.generationStatus !== 'failed' &&
              !interrupted(n),
          ),
          false,
          true,
        )
    } catch (e) {
      if (folderId !== settings.value.folderId) return
      syncError.value = failure(e)
      if (manual) tell(syncError.value, true)
      await checkFolderPermission()
      await refresh()
    } finally {
      syncing.value = false
      if (syncPending) {
        syncPending = false
        if (folderPermission.value === 'granted') void sync(false)
      }
    }
  }
  async function connect() {
    return perform(async () => {
      const handle = await window.showDirectoryPicker({ mode: 'read' })
      if (settings.value.folderHandle && (await handle.isSameEntry(settings.value.folderHandle))) {
        await sync()
        return
      }
      await changeFolder(handle)
    })
  }
  async function disconnect() {
    cancel()
    if (await perform(() => changeFolder(), '폴더 연결을 해제했어요\n기존 카드는 유지돼요'))
      syncError.value = ''
  }
  async function checkReminder() {
    if (document.hidden || !ready.value) return
    now.value = Date.now()
    if (plan.value.queue.length)
      await remind(settings.value, now.value).catch((e) => tell(failure(e), true))
  }
  async function init() {
    try {
      requireCurrent(
        window.isSecureContext && !!crypto.subtle && !!indexedDB,
        'HTTPS 또는 localhost에서 열고 저장소 접근을 허용하세요',
      )
      await refresh()
      if (await recoverInterrupted(data.value.generationJobs)) await refresh()
      ready.value = true
      observeChanges(() => void refresh())
      for (const event of ['online', 'offline'])
        window.addEventListener(event, () => {
          online.value = navigator.onLine
        })
      window.addEventListener('focus', checkReminder)
      document.addEventListener('visibilitychange', checkReminder)
      setInterval(checkReminder, 60000)
      setInterval(() => {
        if (!document.hidden) now.value = Date.now()
      }, 15000)
      await checkReminder()
    } catch (e) {
      tell(failure(e), true)
    }
  }
  return {
    data,
    studyNotes,
    interrupted,
    settings,
    ready,
    online,
    now,
    busy,
    message,
    messageAction,
    error,
    syncError,
    syncing,
    folderPermission,
    requestingRead,
    checkFolderPermission,
    progress,
    generating,
    today,
    days,
    plan,
    stats,
    canPick,
    canUpload,
    dark,
    tell,
    failure,
    refresh,
    perform,
    update,
    importFiles,
    requireApiKey,
    run,
    cancel,
    sync,
    connect,
    disconnect,
    init,
  }
})

if (import.meta.hot) {
  // Recreate the IndexedDB snapshot, folder observer and timers together on store edits.
  import.meta.hot.accept(() => window.location.reload())
}
