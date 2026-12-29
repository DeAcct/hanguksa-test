import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watchEffect } from 'vue'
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
import { remind } from '../services/notifications'
import { statistics } from '../services/statistics'
import { day, countdown } from '../services/time'
import { useCredentials } from './credentials'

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
  const message = ref(''),
    error = ref(false),
    syncError = ref(''),
    syncing = ref(false)
  const credentials = useCredentials()
  const progress = ref(''),
    generating = computed(() => !!progress.value)
  const today = computed(() => day(now.value, settings.value.timeZone))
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
  function tell(text: string, isError = false) {
    clearTimeout(timer)
    message.value = text
    error.value = isError
    if (!isError) timer = window.setTimeout(() => (message.value = ''), 4500)
  }
  function failure(e: unknown) {
    if (e instanceof UserError) return e.message
    if (e instanceof DOMException && e.name === 'QuotaExceededError')
      return '저장 공간이 부족합니다. 백업 후 여유 공간을 확보하세요.'
    if (e instanceof DOMException && e.name === 'NotAllowedError')
      return '접근 권한이 없습니다. 브라우저 설정을 확인하거나 직접 가져오세요.'
    return '작업을 완료하지 못했습니다. 파일 형식과 브라우저 저장 권한을 확인하세요.'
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
    return perform(
      () =>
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
          requireCurrent(parsed.success, '학습량과 날짜, 시간대 설정을 확인하세요.')
          await tx.objectStore('settings').put({ ...latest, ...parsed.data })
        }),
      '설정을 저장했습니다.',
    )
  }
  async function importFiles(files: File[]) {
    return perform(async () => {
      const changed = await ingest(
        files.map((file) => ({ path: file.webkitRelativePath || file.name, file })),
        data.value.notes,
      )
      tell(changed ? changed + '개 필기를 반영했습니다.' : '변경된 필기가 없습니다.')
    })
  }
  async function run(notes: Note[], force = false, auto = false) {
    if (controller || !notes.length) return
    if (!credentials.present) return tell('설정에서 Gemini API 키를 입력하세요.', true)
    if (!online.value) return tell('오프라인입니다. 연결 후 생성하세요.', true)
    controller = new AbortController()
    let count = 0,
      complete = 0
    try {
      for (const note of notes) {
        if (auto && (document.hidden || !settings.value.autoGenerateEnabled)) break
        progress.value = complete + 1 + ' / ' + notes.length + '  ' + note.name
        count += await generate(note, credentials.session.read(), controller.signal, force, auto)
        complete++
        await refresh()
      }
      tell(complete + '개 필기에서 카드 ' + count + '장을 확인했습니다.')
    } catch (e) {
      tell(
        controller.signal.aborted
          ? '생성을 중단했습니다. 보관함에서 이어서 생성할 수 있습니다.'
          : failure(e),
        !controller.signal.aborted,
      )
    } finally {
      controller = undefined
      progress.value = ''
      await refresh()
    }
  }
  function cancel() {
    controller?.abort()
  }
  async function sync(manual = false) {
    if (syncing.value || !settings.value.folderHandle) return
    syncing.value = true
    try {
      const changed = await syncFolder(settings.value, data.value.notes, manual)
      syncError.value = ''
      await refresh()
      if (manual)
        tell(changed ? changed + '개 필기를 반영했습니다.' : '폴더의 최신 상태를 확인했습니다.')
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
      syncError.value = failure(e)
      if (manual) tell(syncError.value, true)
      await refresh()
    } finally {
      syncing.value = false
    }
  }
  async function connect() {
    const ok = await perform(async () => {
      const handle = await window.showDirectoryPicker({ mode: 'read' })
      if (!settings.value.folderHandle || !(await handle.isSameEntry(settings.value.folderHandle)))
        await changeFolder(handle)
    })
    if (ok) await sync(true)
    return ok
  }
  async function disconnect() {
    cancel()
    if (await perform(() => changeFolder(), '폴더 연결을 해제했습니다. 기존 카드는 유지됩니다.'))
      syncError.value = ''
  }
  async function check() {
    if (document.hidden || !ready.value) return
    now.value = Date.now()
    await sync()
    if (plan.value.queue.length)
      await remind(settings.value, now.value).catch((e) => tell(failure(e), true))
  }
  async function init() {
    try {
      requireCurrent(
        window.isSecureContext && !!crypto.subtle && !!indexedDB,
        'HTTPS 또는 localhost에서 열고 저장소 접근을 허용하세요.',
      )
      await refresh()
      if (await recoverInterrupted(data.value.generationJobs)) await refresh()
      ready.value = true
      observeChanges(() => void refresh())
      for (const event of ['online', 'offline'])
        window.addEventListener(event, () => {
          online.value = navigator.onLine
        })
      window.addEventListener('focus', check)
      document.addEventListener('visibilitychange', check)
      setInterval(check, 60000)
      setInterval(() => {
        if (!document.hidden) now.value = Date.now()
      }, 15000)
      await check()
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
    error,
    syncError,
    syncing,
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
    run,
    cancel,
    sync,
    connect,
    disconnect,
    init,
  }
})
