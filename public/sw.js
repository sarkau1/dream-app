// Dusk & Dawn service worker: makes the site installable as an app and lets it open without a
// connection. Everything the app keeps is on the device, so offline it works fully: only the
// one-time import from the old online version needs the network.
//
// - Pages: network first, so every deploy reaches users on their next open. Each app page that
//   loads is kept as the app shell; without a connection the last shell is served, and
//   offline.html only if there is none yet (the very first visit was interrupted). Static pages
//   such as privacy.html are never kept as the shell, or the app would open to them offline.
// - Built files (assets/, named by content hash): cache first. After each page load the worker
//   reads the build's asset-manifest.json, downloads every file of that build (including pages
//   not opened yet) and drops files from older builds.
//
// Nothing here needs changing when the app changes. Bump VERSION only when this file's own
// logic changes: the browser installs the new worker and activate() clears the old caches.
const VERSION = 'v4'
const SHELL_CACHE = `shell-${VERSION}`
const ASSET_CACHE = `assets-${VERSION}`

const scoped = (path) => new URL(path, self.registration.scope).href
const APP_SHELL = scoped('./')
const OFFLINE_URL = scoped('offline.html')
const MANIFEST_URL = scoped('asset-manifest.json')
const PRECACHE = [OFFLINE_URL, scoped('icon-192.png')]

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      await cache.addAll(PRECACHE)
      // Best effort: a failure here mustn't stop the worker installing.
      await cache.add(APP_SHELL).catch(() => {})
      await syncAssets().catch(() => {})
    })(),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== ASSET_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

/** The files of the deployed build, as absolute URLs, from Vite's manifest. */
async function buildFiles() {
  const response = await fetch(MANIFEST_URL, { cache: 'no-store' })
  if (!response.ok) throw new Error(`asset-manifest.json: ${response.status}`)
  const manifest = await response.json()
  const files = new Set()
  for (const chunk of Object.values(manifest)) {
    for (const file of [chunk.file, ...(chunk.css ?? []), ...(chunk.assets ?? [])]) {
      if (file) files.add(scoped(file))
    }
  }
  return files
}

let syncing = null

/** Downloads the current build's files that aren't kept yet and drops the ones it no longer uses. */
function syncAssets() {
  syncing ??= (async () => {
    try {
      const files = await buildFiles()
      const cache = await caches.open(ASSET_CACHE)
      const kept = new Set((await cache.keys()).map((request) => request.url))
      await Promise.all(
        [...files].filter((url) => !kept.has(url)).map((url) => cache.add(url).catch(() => {})),
      )
      await Promise.all(
        [...kept].filter((url) => !files.has(url)).map((url) => cache.delete(url)),
      )
    } finally {
      syncing = null
    }
  })()
  return syncing
}

async function cacheFirst(request) {
  const cached = await caches.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) {
    const cache = await caches.open(ASSET_CACHE)
    await cache.put(request, response.clone())
  }
  return response
}

// A file such as privacy.html or offline.html, rather than one of the app's routes (/journal).
const isStaticPage = (url) => url.pathname.endsWith('.html') && !url.pathname.endsWith('/index.html')

async function page(event) {
  const staticPage = isStaticPage(new URL(event.request.url))
  try {
    const response = await fetch(event.request)
    // GitHub Pages answers deep links (/journal) with the app under a 404 status (see deploy.yml),
    // so any HTML page at an app route is the app shell.
    if (!staticPage && response.headers.get('content-type')?.includes('text/html') && response.status < 500) {
      const cache = await caches.open(SHELL_CACHE)
      event.waitUntil(
        cache
          .put(APP_SHELL, new Response(await response.clone().blob(), { headers: response.headers }))
          .then(() => syncAssets())
          .catch(() => {}),
      )
    }
    return response
  } catch {
    if (staticPage) return (await caches.match(event.request)) ?? (await caches.match(OFFLINE_URL)) ?? Response.error()
    return (await caches.match(APP_SHELL)) ?? (await caches.match(OFFLINE_URL)) ?? Response.error()
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  // Anything off-site (the old online version's server, during an import) goes straight to the
  // network, never through a cache.
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(page(event))
    return
  }
  if (url.href.startsWith(scoped('assets/'))) {
    event.respondWith(cacheFirst(request))
  }
})
