const scope = self.registration.scope
const prefix = 'recall:' + scope + ':'
const current = prefix + '__VERSION__'
const files = __ASSETS__
let installing
async function fill() {
  const cache = await caches.open(current)
  const existing = new Set((await cache.keys()).map((r) => r.url))
  const missing = files.map((f) => new URL(f, scope).href).filter((url) => !existing.has(url))
  if (missing.length)
    await cache.addAll(missing.map((url) => new Request(url, { cache: 'reload' })))
}
function prepare() {
  return (installing ??= fill().finally(() => {
    installing = undefined
  }))
}
self.addEventListener('install', (event) => event.waitUntil(prepare()))
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== current) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('message', (e) => {
  if (e.data === 'activate') e.waitUntil(self.skipWaiting())
  if (e.data === 'verify') e.waitUntil(prepare().catch(() => e.source?.postMessage('cache-error')))
})
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (
    req.method !== 'GET' ||
    !req.url.startsWith(scope) ||
    req.headers.has('authorization') ||
    req.headers.has('x-goog-api-key')
  )
    return
  const url = req.mode === 'navigate' ? new URL('index.html', scope).href : req.url
  event.respondWith(
    caches.open(current).then(async (cache) => {
      const hit = await cache.match(url)
      if (hit) return hit
      return fetch(req)
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const url = scope + '#/study-room'
      const clients = await self.clients.matchAll({ type: 'window' })
      const client = clients.find((c) => c.url.startsWith(scope))
      if (client) {
        client.postMessage('study-room')
        return client.focus()
      }
      return self.clients.openWindow(url)
    })(),
  )
})
