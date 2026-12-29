type FolderObserver = {
  observe(handle: FileSystemDirectoryHandle, options: { recursive: boolean }): Promise<void>
  disconnect(): void
}

// FileSystemObserver isn't in all browsers or in TypeScript's DOM declarations yet.
type ObserverConstructor = new (callback: (records: { type: string }[]) => void) => FolderObserver

export function watchFolder(handle: FileSystemDirectoryHandle, sync: () => void) {
  const Observer = (window as Window & { FileSystemObserver?: ObserverConstructor })
    .FileSystemObserver
  let observer: FolderObserver | undefined
  let pending: number | undefined
  let fallback: number | undefined
  let stopped = false

  function schedule() {
    if (stopped || document.hidden) return
    // Editors often write a temporary file and rename it over the original.
    window.clearTimeout(pending)
    pending = window.setTimeout(sync, 300)
  }
  function useFallback() {
    observer?.disconnect()
    observer = undefined
    if (stopped || fallback !== undefined) return
    window.addEventListener('focus', schedule)
    fallback = window.setInterval(schedule, 15000)
  }
  async function start() {
    if (Observer) {
      try {
        const active = new Observer((records) => {
          if (records.some((record) => record.type === 'errored')) useFallback()
          schedule()
        })
        observer = active
        await active.observe(handle, { recursive: true })
        if (stopped) active.disconnect()
      } catch {
        useFallback()
      }
    } else useFallback()
    // Reconcile edits made before the observation was registered.
    if (!stopped && !document.hidden) sync()
  }
  document.addEventListener('visibilitychange', schedule)
  void start()
  return () => {
    stopped = true
    observer?.disconnect()
    window.clearInterval(fallback)
    window.clearTimeout(pending)
    window.removeEventListener('focus', schedule)
    document.removeEventListener('visibilitychange', schedule)
  }
}
