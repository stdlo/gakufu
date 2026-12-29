// Keeps the built app in the browser so it opens with no network. The
// build puts `VERSION`, `FILES`, `LATER`, and `ALONE` above this code: a
// name that changes whenever one of the app's files does, the list of the
// files every visitor needs, the list of those that only the transcriber
// needs, which are large and so are fetched together when it is first
// used, and the list of those fetched each by itself when it is first
// used, such as a look's font.

// What was fetched later is kept here, from one version to the next.
const KEPT = 'gakufu-kept'
const LATER_ADDRESSES = new Set(LATER.map(addressOf))
const ALONE_ADDRESSES = new Set(ALONE.map(addressOf))

function addressOf(file) {
  return new URL(file, self.location).href
}

// A file's address without the part of its name that changes with its
// contents, by which a kept file is known again in the next version.
function lastingName(address) {
  return address.replace(/-[\w-]{8}(?=\.[^./]+$)/, '')
}

// Brings what is kept up to this version, so that what was fetched once
// goes on working with no network: the transcriber's files in a browser
// that has used it, and each file used alone that was kept before.
async function renewKept() {
  const kept = await caches.open(KEPT)
  const had = (await kept.keys()).map((request) => request.url)
  const have = new Set(had)
  const names = new Set(had.map(lastingName))
  const hadLater = LATER.some((file) => names.has(lastingName(addressOf(file))))
  const wanted = [
    ...(hadLater ? LATER : []),
    ...ALONE.filter((file) => names.has(lastingName(addressOf(file)))),
  ]
  await kept.addAll(wanted.filter((file) => !have.has(addressOf(file))))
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
      !LATER_ADDRESSES.has(request.url) && !ALONE_ADDRESSES.has(request.url),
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

// A file used alone, from what is kept, or else fetched and kept. In a
// browser that won't keep it, it is fetched each time.
async function alone(request) {
  const kept = await caches.open(KEPT)
  const cached = await kept.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok)
    await kept.put(request, response.clone()).catch(() => undefined)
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
  if (ALONE_ADDRESSES.has(url.href)) {
    event.respondWith(alone(request))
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
