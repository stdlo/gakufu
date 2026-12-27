// Keeps the built app in the browser so it opens with no network. The
// build puts `VERSION` and `FILES` above this code: the list of the
// app's files, and a name that changes whenever one of them does.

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
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            // Only Gakufu's own earlier versions: other apps on the same
            // address keep theirs.
            .filter((name) => name.startsWith('gakufu-') && name !== VERSION)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

// The app's own files come from the cache; everything else, the import
// service included, goes to the network untouched.
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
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
