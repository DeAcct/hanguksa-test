import { prefs, write } from '../db'
import { noteSchema, requireCurrent, revision, type Note, type Preferences } from '../types/domain'
import { normalizeMarkdown, sha256 } from './markdown'

const ignoredEntry = /^(?:templates?|settings?|config|템플릿|서식|설정)(?:\.md)?$/i
const schedule = /\.schedule\.md$/i

export function eligible(path: string) {
  return (
    /\.md$/i.test(path) &&
    !schedule.test(path) &&
    !path.split(/[\\/]/).some((part) => part.startsWith('.') || ignoredEntry.test(part))
  )
}

// Old imports and backups can still contain trackers referenced by existing cards.
export const isStudyNote = (note: Note) =>
  !note.excludedBySchedule && !schedule.test(note.relativePath)
export type Source = { path: string; file: File | FileSystemFileHandle }
async function walk(folder: FileSystemDirectoryHandle, path = '') {
  const files: Source[] = []
  for await (const entry of folder.values()) {
    const relative = path + entry.name
    if (entry.kind === 'directory') {
      if (eligible(relative + '/file.md')) files.push(...(await walk(entry, relative + '/')))
    } else if (/\.md$/i.test(entry.name)) files.push({ path: relative, file: entry })
  }
  return files
}

export async function ingest(sources: Source[], old: Note[], folderId: string | null = null) {
  const inputs = sources.filter((s) => eligible(s.path))
  const paths = new Set(inputs.map((s) => s.path))
  // A folder scan can observe a rename from X.md to X.schedule.md without reading the tracker.
  const scheduleStems = new Set(
    sources
      .filter(({ path }) => (folderId || path.includes('/')) && schedule.test(path))
      .map(({ path }) => path.replace(schedule, '')),
  )
  requireCurrent(
    folderId || paths.size || scheduleStems.size,
    '진도표(.schedule.md)를 제외한 Markdown 필기를 선택하세요.',
  )
  requireCurrent(
    paths.size === inputs.length,
    '파일 이름이 겹칩니다. 하위 경로를 포함한 폴더로 가져오세요.',
  )
  const previous = old.filter((n) => n.folderId === folderId)
  const markedAsSchedule = (note: Note) =>
    scheduleStems.has(note.relativePath.replace(/\.md$/i, ''))
  const byPath = new Map(previous.map((n) => [n.relativePath, n]))
  const files = []
  for (const { file: source, path } of inputs) {
    const file = 'getFile' in source ? await source.getFile() : source
    requireCurrent(file.size <= 5_000_000, '5MB가 넘는 필기는 나눠서 가져오세요.')
    const known = byPath.get(path)
    const unchanged =
      folderId && known && known.lastModified === file.lastModified && known.size === file.size
    const normalizedContent = unchanged
      ? known.normalizedContent
      : normalizeMarkdown(await file.text())
    const contentHash = unchanged ? known.contentHash : await sha256(normalizedContent)
    files.push({
      name: file.name,
      relativePath: path,
      lastModified: file.lastModified,
      size: file.size,
      normalizedContent,
      contentHash,
    })
  }
  const changes: Note[] = []
  const matched = new Set<string>()
  for (const file of files) {
    let prev = byPath.get(file.relativePath)
    if (!prev && folderId) {
      const missing = previous.filter(
        (n) =>
          isStudyNote(n) &&
          !paths.has(n.relativePath) &&
          !markedAsSchedule(n) &&
          n.contentHash === file.contentHash,
      )
      if (
        missing.length === 1 &&
        files.filter((f) => f.contentHash === file.contentHash).length === 1
      )
        prev = missing[0]
      if (!prev) {
        const detached = old.filter(
          (n) =>
            n.folderId !== folderId &&
            n.sourceStatus === 'missing' &&
            n.relativePath === file.relativePath &&
            n.contentHash === file.contentHash,
        )
        if (detached.length === 1) prev = detached[0]
      }
    }
    if (prev) matched.add(prev.id)
    const sourceStatus = folderId ? 'linked' : 'imported'
    if (
      prev &&
      isStudyNote(prev) &&
      prev.relativePath === file.relativePath &&
      prev.contentHash === file.contentHash &&
      prev.sourceStatus === sourceStatus &&
      prev.lastModified === file.lastModified &&
      prev.size === file.size
    )
      continue
    changes.push(
      noteSchema.parse({
        ...file,
        id: prev?.id ?? crypto.randomUUID(),
        folderId,
        sourceStatus,
        createdAt: prev?.createdAt ?? Date.now(),
        updatedAt: revision(prev?.updatedAt ?? 0),
        generatedAt: prev?.generatedAt ?? null,
        generatedHash: prev?.generatedHash ?? null,
        generationStatus:
          prev?.generatedHash === file.contentHash
            ? 'done'
            : prev?.contentHash === file.contentHash
              ? prev.generationStatus
              : prev
                ? 'changed'
                : 'new',
      }),
    )
  }
  for (const n of previous) {
    if (matched.has(n.id) || !isStudyNote(n)) continue
    if (markedAsSchedule(n)) {
      // Keep the original record for card references. Importing X.md again clears the marker.
      changes.push({
        ...n,
        sourceStatus: 'missing',
        excludedBySchedule: true,
        updatedAt: revision(n.updatedAt),
      })
    } else if (folderId && n.sourceStatus !== 'missing') {
      changes.push({ ...n, sourceStatus: 'missing', updatedAt: revision(n.updatedAt) })
    }
  }
  if (!changes.length) return 0
  await write(async (tx) => {
    const settings = await prefs(tx)
    if (folderId) requireCurrent(settings.folderId === folderId)
    const notes = tx.objectStore('notes')
    const current = (await notes.getAll()).filter((n) => n.folderId === folderId)
    requireCurrent(
      current.length === previous.length &&
        current.every((n) => byPath.get(n.relativePath)?.updatedAt === n.updatedAt),
    )
    const versions = new Map(old.map((n) => [n.id, n.updatedAt]))
    for (const change of changes) {
      requireCurrent((await notes.get(change.id))?.updatedAt === versions.get(change.id))
      await notes.put(change)
    }
    if (folderId) await tx.objectStore('settings').put({ ...settings, lastSync: Date.now() })
  })
  return changes.filter(isStudyNote).length
}
export async function changeFolder(handle?: FileSystemDirectoryHandle) {
  return write(async (tx) => {
    const s = await prefs(tx)
    const notes = tx.objectStore('notes')
    if (s.folderId)
      for (const n of await notes.getAll())
        if (n.folderId === s.folderId)
          await notes.put({ ...n, sourceStatus: 'missing', updatedAt: revision(n.updatedAt) })
    await tx.objectStore('settings').put({
      ...s,
      folderHandle: handle,
      folderId: handle ? crypto.randomUUID() : undefined,
      lastSync: undefined,
      autoGenerateEnabled: false,
    })
  })
}
export async function syncFolder(s: Preferences, notes: Note[], request = false) {
  const handle = s.folderHandle
  if (!handle || !s.folderId) return
  const permission = request
    ? await handle.requestPermission({ mode: 'read' })
    : await handle.queryPermission({ mode: 'read' })
  if (permission !== 'granted') {
    if (notes.some((n) => n.folderId === s.folderId && n.sourceStatus === 'linked'))
      await write(async (tx) => {
        const store = tx.objectStore('notes')
        for (const n of await store.getAll())
          if (n.folderId === s.folderId && n.sourceStatus === 'linked')
            await store.put({ ...n, sourceStatus: 'denied', updatedAt: revision(n.updatedAt) })
      })
    requireCurrent(false, '폴더 읽기 권한이 필요합니다. 다시 허용하거나 파일을 직접 가져오세요.')
  }
  return ingest(await walk(handle), notes, s.folderId)
}
