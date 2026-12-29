// Keeps the built app in the browser so it opens with no network. The
// build puts `VERSION`, `FILES`, `LATER`, and `READER` above this code: a
// name that starts with the build's own and changes whenever one of the
// app's files does, the list of the files every visitor needs, the list of
// those fetched when they are first used, which are what only the
// transcriber, one sampled sound, or reading a PDF or a photo needs, a
// look's font, and the list of what changed, and the folder of those that
// are for reading.
//
// A newer build answers for every page as soon as it is installed, so the
// next page loaded is the newer one. A page that was open goes on running
// the build it was loaded from, and asks for the rest of that build when
// it first needs it, which the server no longer has: a build's files are
// kept for as long as a page of it is open.

// What was fetched later is kept here, from one version to the next.
const KEPT = 'gakufu-kept'
const LATER_ADDRESSES = new Set(LATER.map(addressOf))
const READER_ADDRESS = addressOf(READER)

function addressOf(file) {
  return new URL(file, self.location).href
}

// The reader's files are kept one by one, each as it is first fetched:
// together they are some 200 MB, which the page shows arriving and which a
// reading that is cancelled leaves off fetching.
function isOfReader(address) {
  return address.startsWith(READER_ADDRESS)
}

// The other files fetched later that are in one folder go together, since
// none is of use without the others: the transcriber's, and each sound's. A
// file that is used by itself has a folder of its own.
function folderOf(address) {
  return address.slice(0, address.lastIndexOf('/') + 1)
}

function laterIn(folder) {
  return LATER.filter((file) => folderOf(addressOf(file)) === folder)
}

// Brings what is kept up to this version, in a browser that has used the
// transcriber, a sampled sound, a look's font, or the list of what changed:
// once fetched, it goes on working with no network. What has never been used
// is still not fetched. Nor are the reader's files, which are many times the
// size: a new one is fetched when a page is next read.
async function renewKept() {
  const kept = await caches.open(KEPT)
  const have = new Set((await kept.keys()).map((request) => request.url))
  const used = new Set([...have].map(folderOf))
  await kept.addAll(
    LATER.filter((file) => {
      const address = addressOf(file)
      return (
        !isOfReader(address) &&
        used.has(folderOf(address)) &&
        !have.has(address)
      )
    }),
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      // The page and the other files with fixed names are fetched afresh,
      // past the browser's own cache, so a new version never keeps an old
      // page that names files now gone. A file under assets/ is named after
      // its content, so the copy the browser has just fetched for the page
      // is the same file, and is taken instead of fetching it twice.
      .then((cache) =>
        cache.addAll(
          FILES.map(
            (file) =>
              new Request(file, {
                cache: file.startsWith('assets/') ? 'default' : 'reload',
              }),
          ),
        ),
      )
      // What can't be brought up to this version now is fetched when it is
      // next used, and keeps nobody from the rest of the version.
      .then(() => renewKept().catch(() => undefined))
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

// Whether a page of the build that a version is of is open. A page holds a
// lock named after its build for as long as it is open, and the browser
// lets go of the lock when the page is gone, however it went. Builds made
// with no commit to name them share a name, and are kept together.
function isOfOpenPage(version, locks) {
  return locks.some(({ name }) => version.startsWith(`${name}-`))
}

// Drops each earlier version that no open page was loaded from, and once
// none is left, what they fetched later. Only Gakufu's own: other apps on
// the same address keep theirs.
async function dropUnused() {
  const { held } = await navigator.locks.query()
  const earlier = (await caches.keys()).filter(
    (name) => name.startsWith('gakufu-') && name !== VERSION && name !== KEPT,
  )
  const unused = earlier.filter((name) => !isOfOpenPage(name, held))
  await Promise.all(unused.map((name) => caches.delete(name)))
  if (unused.length === earlier.length) await pruneKept()
}

self.addEventListener('activate', (event) => {
  event.waitUntil(dropUnused().then(() => self.clients.claim()))
})

// The fetch of each folder of later files that is under way.
const fetchingLater = new Map()

// How long, in milliseconds, a folder may take to come: as long as the page
// waits for a sound's.
const LONGEST_FOR_FOLDER = 40_000

// Fetches and keeps all of a folder, once however many of its files are
// asked for meanwhile, then answers with the one asked for. In a browser
// that won't keep them, as when its storage is full, each is fetched when
// it is asked for. A folder with a file that stalls is left off, or every
// later asking would wait for that file for as long as this worker lives.
async function withItsFolder(request, kept) {
  const folder = folderOf(request.url)
  if (!fetchingLater.has(folder)) {
    const signal = AbortSignal.timeout(LONGEST_FOR_FOLDER)
    fetchingLater.set(
      folder,
      kept
        .addAll(laterIn(folder).map((file) => new Request(file, { signal })))
        .catch(() => undefined)
        .finally(() => fetchingLater.delete(folder)),
    )
  }
  await fetchingLater.get(folder)
  return (await kept.match(request)) ?? fetch(request)
}

// How often, in milliseconds, a file that is arriving looks whether whoever
// asked for it is still there.
const ASKER_LOOKED_FOR_EVERY = 500

// Fetches one file and answers with it as it arrives, keeping it too. In a
// browser that won't keep it, it is fetched each time. The keeping would go on
// reading a file that the page has stopped asking for, so the fetch is ended
// with the answer, and what had come is not kept. Firefox does not tell a
// service worker that its answer is no longer read, so whoever asked is
// looked for while the file arrives, and the fetch is ended once they are
// gone: a reading that is cancelled ends the worker that asked.
async function onItsOwn(event, kept) {
  const fetching = new AbortController()
  const response = await fetch(event.request, { signal: fetching.signal })
  if (!response.ok || !response.body) return response
  const [toAnswer, toKeep] = response.body.tee()
  event.waitUntil(
    kept
      .put(event.request, new Response(toKeep, response))
      .catch(() => undefined),
  )
  const reader = toAnswer.getReader()
  // A file opened as a page of its own was asked for by nobody that can be
  // looked for.
  if (event.clientId) {
    const looking = setInterval(async () => {
      if (!(await self.clients.get(event.clientId))) fetching.abort()
    }, ASKER_LOOKED_FOR_EVERY)
    const stopLooking = () => clearInterval(looking)
    reader.closed.then(stopLooking, stopLooking)
  }
  const answer = new ReadableStream({
    async pull(controller) {
      const { done, value } = await reader.read()
      if (done) controller.close()
      else controller.enqueue(value)
    },
    cancel: () => fetching.abort(),
  })
  return new Response(answer, response)
}

// A file fetched later, from what is kept, or fetched now and kept.
async function later(event) {
  const { request } = event
  const kept = await caches.open(KEPT)
  const cached = await kept.match(request)
  if (cached) return cached
  return isOfReader(request.url)
    ? onItsOwn(event, kept)
    : withItsFolder(request, kept)
}

// One of the app's files that is not fetched later: from this version, or
// for a page of an earlier build from that build's, and otherwise from the
// server.
async function ownFile(request) {
  const version = await caches.open(VERSION)
  return (
    (await version.match(request)) ??
    (await caches.match(request)) ??
    fetch(request)
  )
}

// The page, which is kept as './' whatever address opened it, and is this
// version's alone. Opening it is also when the versions that the pages
// closed since were of are dropped.
async function page(event) {
  event.waitUntil(dropUnused())
  const version = await caches.open(VERSION)
  return (await version.match('./')) ?? fetch(event.request)
}

// The app's own files come from the cache; everything else, the import
// service included, goes to the network untouched.
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (LATER_ADDRESSES.has(url.href)) {
    event.respondWith(later(event))
    return
  }
  // A link that downloads one of the app's files is a navigation too, and
  // must get that file, not the page.
  const folder = new URL('./', self.location).pathname
  const isPage =
    request.mode === 'navigate' &&
    (url.pathname === folder || url.pathname === `${folder}index.html`)
  event.respondWith(isPage ? page(event) : ownFile(request))
})
