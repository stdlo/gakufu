// Keeps the built app in the browser so it opens with no network. The
// build puts `VERSION`, `FILES`, `LATER`, and `READER` above this code: a
// name that starts with the build's own and changes whenever one of the
// app's files does, the list of the files every visitor needs, the list of
// those fetched when they are first used, which are what only the
// transcriber, one sampled sound, reading a soundfont, keeping scores at a
// place, or reading a PDF or a photo needs, a look's font or a song's, and
// the list of what changed, and the folder of those that are for reading a PDF
// or a photo.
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

// The other files fetched later that are in one folder are used together:
// the transcriber's, and each sound's. A file that is used by itself has a
// folder of its own.
function folderOf(address) {
  return address.slice(0, address.lastIndexOf('/') + 1)
}

// How long, in milliseconds, the files fetched later may stand still, with
// no piece of any of them coming, before they are left off, and how often
// that is looked at.
const LONGEST_STILL = 40_000
const STILL_LOOKED_FOR_EVERY = 500

// When a piece of any of them last came. A slow network may bring one file
// after another, so one that waits its turn has not stalled.
let lastCame = 0

// Fetches a file that is to be kept, however slowly it comes, and leaves
// off once it stands still, or whoever asked would wait for good.
async function fetchUnlessStill(request) {
  const fetching = new AbortController()
  const asked = performance.now()
  const looking = setInterval(() => {
    const stillFor = performance.now() - Math.max(asked, lastCame)
    if (stillFor >= LONGEST_STILL) fetching.abort()
  }, STILL_LOOKED_FOR_EVERY)
  const stopLooking = () => clearInterval(looking)
  let response
  try {
    response = await fetch(request, { signal: fetching.signal })
  } catch (error) {
    stopLooking()
    throw error
  }
  if (!response.ok || !response.body) {
    stopLooking()
    return response
  }
  const { readable, writable } = new TransformStream({
    transform(piece, whole) {
      lastCame = performance.now()
      whole.enqueue(piece)
    },
  })
  response.body.pipeTo(writable).then(stopLooking, stopLooking)
  return new Response(readable, response)
}

// Brings what is kept up to this version, in a browser that has used the
// transcriber, a sampled sound, a soundfont, a look's font, a song's, or the
// list of what changed: once fetched, it goes on working with no network. What
// has never been used is still not fetched. Nor are the reader's files, which
// are many times the size: a new one is fetched when a page is next read. Of a
// folder that came only in part, the rest is fetched too. Each file is kept as
// it comes, so that one install that is cut off leaves less for the next.
async function renewKept() {
  const kept = await caches.open(KEPT)
  const have = new Set((await kept.keys()).map((request) => request.url))
  const used = new Set([...have].map(folderOf))
  const missing = LATER.map(addressOf).filter(
    (address) =>
      !isOfReader(address) && used.has(folderOf(address)) && !have.has(address),
  )
  for (const address of missing) {
    const response = await fetchUnlessStill(address)
    if (response.ok) await kept.put(address, response)
  }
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

// Fetches one file and answers with it as it arrives, so that whoever asked
// sees it coming. It is kept once it is whole, whether or not they still
// want it by then, for the next time it is asked for. In a browser that won't
// keep it, as when its storage is full, it is fetched each time.
async function keptOnceWhole(event, kept) {
  const response = await fetchUnlessStill(event.request)
  if (!response.ok) return response
  event.waitUntil(
    kept.put(event.request, response.clone()).catch(() => undefined),
  )
  return response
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
    : keptOnceWhole(event, kept)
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

// Tells a page of an earlier build where the list of what changed is in this
// one, so that it can say what a reload brings. The name of the file is made
// from what is in it, so only this build knows it.
const CHANGELOG = LATER.find((file) => file.startsWith('later/changelog/'))

self.addEventListener('message', ({ data, ports: [answer] }) => {
  if (data === 'changelog') answer.postMessage(addressOf(CHANGELOG))
})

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
