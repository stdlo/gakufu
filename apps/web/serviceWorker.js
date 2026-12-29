// Keeps the built app in the browser so it opens with no network. The
// build puts `VERSION`, `FILES`, `LATER`, and `READER` above this code: a
// name that changes whenever one of the app's files does, the list of the
// files every visitor needs, the list of those that only the transcriber
// needs, and the list of those that only reading a PDF or a photo needs.
// The last two are large and so are fetched when each is first used.

// What was fetched later is kept here, from one version to the next.
const KEPT = 'gakufu-kept'
const LATER_ADDRESSES = new Set(LATER.map(addressOf))
const READER_ADDRESSES = new Set(READER.map(addressOf))

function addressOf(file) {
  return new URL(file, self.location).href
}

// Brings what is kept up to this version, in a browser that has used the
// transcriber: once fetched, it goes on working with no network. The
// reader's files are not renewed here: they are a hundred times the size,
// and a new one is fetched when a page is next read.
async function renewKept() {
  const kept = await caches.open(KEPT)
  const have = new Set((await kept.keys()).map((request) => request.url))
  const missing = LATER.filter((file) => !have.has(addressOf(file)))
  if (missing.length === LATER.length) return
  await kept.addAll(missing)
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      // Each file is fetched afresh, past the browser's own cache, so a
      // new version never keeps an old page that names files now gone.
      .then((cache) =>
        cache.addAll(
          FILES.map((file) => new Request(file, { cache: 'reload' })),
        ),
      )
      .then(renewKept)
      .then(() => self.skipWaiting()),
  )
})

// Drops what an earlier version fetched later and this one has no use for.
async function pruneKept() {
  const kept = await caches.open(KEPT)
  const stale = (await kept.keys()).filter(
    (request) =>
      !LATER_ADDRESSES.has(request.url) && !READER_ADDRESSES.has(request.url),
  )
  await Promise.all(stale.map((request) => kept.delete(request)))
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            // Only Gakufu's own earlier versions: other apps on the same
            // address keep theirs.
            .filter(
              (name) =>
                name.startsWith('gakufu-') && name !== VERSION && name !== KEPT,
            )
            .map((name) => caches.delete(name)),
        ),
      )
      .then(pruneKept)
      .then(() => self.clients.claim()),
  )
})

// The one fetch of the later files that is under way, if any.
let fetchingLater

// A file fetched later, from what is kept. The first time one is asked
// for, all of them are fetched and kept together, since none is of use
// without the others. In a browser that won't keep them, as when its
// storage is full, each is fetched when it is asked for.
async function later(request) {
  const kept = await caches.open(KEPT)
  const cached = await kept.match(request)
  if (cached) return cached
  fetchingLater ??= kept
    .addAll(LATER)
    .catch(() => undefined)
    .finally(() => {
      fetchingLater = undefined
    })
  await fetchingLater
  return (await kept.match(request)) ?? fetch(request)
}

// A file of the reader, from what is kept. Each is kept as it is first
// fetched: together they are some 200 MB, which the page shows arriving
// and which a reading that is cancelled leaves off fetching. In a browser
// that won't keep one, as when its storage is full, it is fetched each time.
async function readerFile(event) {
  const kept = await caches.open(KEPT)
  const cached = await kept.match(event.request)
  if (cached) return cached
  const response = await fetch(event.request)
  if (response.ok) {
    event.waitUntil(
      kept.put(event.request, response.clone()).catch(() => undefined),
    )
  }
  return response
}

// The app's own files come from the cache; everything else, the import
// service included, goes to the network untouched.
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (LATER_ADDRESSES.has(url.href)) {
    event.respondWith(later(request))
    return
  }
  if (READER_ADDRESSES.has(url.href)) {
    event.respondWith(readerFile(event))
    return
  }
  // The page is kept as './', whatever address opened it. A link that
  // downloads one of the app's files is a navigation too, and must get
  // that file, not the page.
  const page = new URL('./', self.location).pathname
  const isPage =
    request.mode === 'navigate' &&
    (url.pathname === page || url.pathname === `${page}index.html`)
  const wanted = isPage ? './' : request
  event.respondWith(
    caches
      .open(VERSION)
      .then((cache) => cache.match(wanted))
      .then((cached) => cached ?? fetch(request)),
  )
})
