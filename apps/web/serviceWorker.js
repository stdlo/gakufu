// Keeps the built app in the browser so it opens with no network. The
// build puts `VERSION`, `FILES`, and `LATER` above this code: a name that
// changes whenever one of the app's files does, the list of the files
// every visitor needs, and the list of those that only the transcriber or
// one sampled sound needs, which are large and so are fetched when that
// is first used.

// What was fetched later is kept here, from one version to the next.
const KEPT = 'gakufu-kept'
const LATER_ADDRESSES = new Set(LATER.map(addressOf))

function addressOf(file) {
  return new URL(file, self.location).href
}

// The files fetched later that are in one folder go together, since none
// is of use without the others: the transcriber's, and each sound's.
function folderOf(address) {
  return address.slice(0, address.lastIndexOf('/') + 1)
}

function laterIn(folder) {
  return LATER.filter((file) => folderOf(addressOf(file)) === folder)
}

// Brings what is kept up to this version, in a browser that has used the
// transcriber or a sampled sound: once fetched, it goes on working with no
// network. What has never been used is still not fetched.
async function renewKept() {
  const kept = await caches.open(KEPT)
  const have = new Set((await kept.keys()).map((request) => request.url))
  const used = new Set([...have].map(folderOf))
  await kept.addAll(
    LATER.filter((file) => {
      const address = addressOf(file)
      return used.has(folderOf(address)) && !have.has(address)
    }),
  )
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
    (request) => !LATER_ADDRESSES.has(request.url),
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

// The fetch of each folder of later files that is under way.
const fetchingLater = new Map()

// A file fetched later, from what is kept. The first time one is asked
// for, all of its folder are fetched and kept together. In a browser that
// won't keep them, as when its storage is full, each is fetched when it
// is asked for.
async function later(request) {
  const kept = await caches.open(KEPT)
  const cached = await kept.match(request)
  if (cached) return cached
  const folder = folderOf(request.url)
  if (!fetchingLater.has(folder)) {
    fetchingLater.set(
      folder,
      kept
        .addAll(laterIn(folder))
        .catch(() => undefined)
        .finally(() => fetchingLater.delete(folder)),
    )
  }
  await fetchingLater.get(folder)
  return (await kept.match(request)) ?? fetch(request)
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
