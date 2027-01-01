// The built app as GitHub Pages serves it: from a folder of a server, with
// its service worker in control.

import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import {
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { createServer, type Server, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { after, before, test, type TestContext } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import {
  importMusicXml,
  odeToJoy,
  readMxl,
  scoreToFile,
  type Score,
} from '@gakufu/core'
import { scoreToLink } from '@gakufu/core/link'
import { strFromU8, unzipSync } from 'fflate'
import {
  chromiumOnly,
  launch,
  microphoneAllowed,
  skippedIn,
} from '@gakufu/test-browser'
import type { Browser, CDPSession, Locator, Page } from 'playwright'
import { build } from 'vite'
import type { Changelog } from '../../src/changelog.ts'
import { builtApp, builtPackages } from './builtApp.ts'
import {
  focusedName,
  openOptions,
  openPanel,
  openSounds,
  recordingsReady,
} from './editorPage.ts'
import { laidOut } from './laidOut.ts'
import { printedPdf } from './madeBook.ts'
import { fingerOn } from './phonePage.ts'
import { savedScore } from './savedScore.ts'
import { soundFile } from './soundFile.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  // A browser compiles the model's runtime only when it is served as this.
  '.wasm': 'application/wasm',
  // A browser imports a script only when it is served as one.
  '.mjs': 'text/javascript',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
}

// The run's build of the app, a later one, and the one the server hands
// out now.
const dist = builtApp()
let newer: string
let served: string
// Each file the server was asked for, in order.
const asked: string[] = []
// A file the server refuses for now, as a network that fails would.
let refused: string | undefined
// Whether a browser may keep what it is sent, as GitHub Pages lets it for
// ten minutes.
let isKept = true
// A file the server begins to send and never ends, and each file whose
// sending was left off by whoever asked for it.
let unending: string | undefined
// Says when the browser asks for that file, and when it leaves off
// fetching it.
const unendingFetch = new EventEmitter<{ asked: []; leftOff: [] }>()
// A folder whose files come only as fast as the test sends them, and those
// of its files that are on their way, each with what is still to be sent.
let slowFolder: string | undefined
type Sending = { response: ServerResponse; left: Buffer }
const sending = new Set<Sending>()
// Whether what reads a PDF runs with no way to switch stacks in WebAssembly,
// as in Safari before 27.
let isWithoutSwitching = false
const NO_SWITCHING =
  'delete WebAssembly.Suspending; delete WebAssembly.promising;\n'
let server: Server
let browser: Browser
let address: string

// Adds a change to the list of a build, as a commit after its last would,
// under another name, as a list with other words in it has.
async function bringChange(folder: string, text: string): Promise<void> {
  const lists = join(folder, 'later/changelog')
  const [name = ''] = await readdir(lists)
  const list: Changelog = JSON.parse(await readFile(join(lists, name), 'utf8'))
  const { bringers, releases } = list
  bringers.push({ name: 'brought', at: 0, after: [bringers.length - 1] })
  releases[0]?.kinds[0]?.changes.unshift({
    text,
    broughtBy: bringers.length - 1,
  })
  await writeFile(join(lists, name), JSON.stringify(list))
  await rename(join(lists, name), join(lists, `newer-${name}`))
  const worker = join(folder, 'sw.js')
  const code = await readFile(worker, 'utf8')
  await writeFile(worker, code.replaceAll(name, `newer-${name}`))
}

before(async () => {
  newer = await mkdtemp(join(tmpdir(), 'gakufu-newer-'))
  // The build names itself after the commit GitHub gives it.
  process.env.GITHUB_SHA = 'newer00'
  await build({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    logLevel: 'silent',
    build: {
      outDir: newer,
      emptyOutDir: true,
      // Every script of the newer build has another name than in the
      // first, as when every part of the app has changed.
      rolldownOptions: {
        output: {
          entryFileNames: 'assets/[name]-newer-[hash].js',
          chunkFileNames: 'assets/[name]-newer-[hash].js',
        },
      },
    },
  })
  delete process.env.GITHUB_SHA
  await bringChange(newer, 'A change of the newer build.')
  served = dist
  server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    const file = normalize(pathname.replace(/^\/gakufu\//, '') || 'index.html')
    if (!pathname.startsWith('/gakufu/') || file.startsWith('..')) {
      response.writeHead(404).end()
      return
    }
    asked.push(file)
    if (file === refused) {
      response.writeHead(503).end()
      return
    }
    if (file === unending) {
      unendingFetch.emit('asked')
      response.on('close', () => unendingFetch.emit('leftOff'))
      response.writeHead(200).write(new Uint8Array(100_000))
      return
    }
    readFile(join(served, file)).then(
      (body) => {
        response.writeHead(200, {
          'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
          'cache-control': isKept ? 'max-age=600' : 'no-store',
        })
        if (isWithoutSwitching && file.startsWith('reader/readPages')) {
          response.write(NO_SWITCHING)
        }
        if (slowFolder && file.startsWith(slowFolder)) {
          response.flushHeaders()
          const slowly = { response, left: body }
          sending.add(slowly)
          response.on('close', () => sending.delete(slowly))
        } else response.end(body)
      },
      () => response.writeHead(404).end(),
    )
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const bound = server.address()
  if (!bound || typeof bound === 'string') throw new Error('No port')
  address = `http://localhost:${bound.port}/gakufu/`
  browser = await launch({ hasMicrophone: true })
})

after(async () => {
  await browser.close()
  server.close()
  await rm(newer, { recursive: true })
})

// A page of the built app that its service worker controls.
async function openControlled(): Promise<Page> {
  const context = await browser.newContext({
    acceptDownloads: true,
    ...microphoneAllowed,
  })
  const page = await context.newPage()
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  return page
}

// Waits until the worker has kept so many files with these words in their
// address. A cache tells nobody that it changed, so it is asked again each
// frame.
async function keptFiles(
  page: Page,
  words: string,
  count: number,
): Promise<void> {
  await page.evaluate(
    async ({ words, count }) => {
      const kept = await caches.open('gakufu-kept')
      for (;;) {
        const files = await kept.keys()
        if (files.filter(({ url }) => url.includes(words)).length >= count) {
          return
        }
        await new Promise(requestAnimationFrame)
      }
    },
    { words, count },
  )
}

test('the built app opens again with no network, and opens a score', async () => {
  const page = await openControlled()
  await page.context().setOffline(true)
  await page.reload()
  // The editor is in files of its own, which are kept too.
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems .vf-notehead').first().waitFor()
  await page.context().close()
})

test('the tools open with no network, though none was open before, and hear a tune in a file', async () => {
  const page = await openControlled()
  await page.context().setOffline(true)
  await page.goto(`${address}#/tools/metronome`)
  await page.getByRole('button', { name: 'Tap' }).waitFor()
  await page.getByRole('button', { name: 'Tuner' }).click()
  await page.getByText('Press Start, then play a string.').waitFor()
  await page.getByRole('button', { name: 'Record' }).click()
  await page
    .getByLabel('Import sound')
    .setInputFiles(soundFile([[72, 0.5, 0.95]], 1.5))
  await page.getByRole('status').getByText('1 note', { exact: true }).waitFor()
  await page.context().close()
})

test('a book is kept as its pages with nothing fetched for it before and none of it sent, and is read with no network', async () => {
  asked.length = 0
  const page = await openControlled()
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') sent.push(request.url())
  })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('button', { name: 'Import PDF' }).click()
  await page.getByLabel('PDF or photos').setInputFiles(printedPdf(3))
  assert.deepEqual([...askedLater(), ...askedOfReader()], [])
  await page.getByRole('button', { name: 'Keep as pages' }).click()
  await page.getByRole('button', { name: 'Keep', exact: true }).click()
  const drawn = (name: string) =>
    page.getByRole('img', { name, exact: true }).locator('canvas[data-drawn]')
  await drawn('Pages 1, 2').first().waitFor()
  assert.deepEqual(sent, [])

  await page.context().setOffline(true)
  await page.goto(address)
  await page.getByRole('link', { name: /^Printed/ }).click()
  await drawn('Pages 1, 2').first().waitFor()
  await page.keyboard.press('PageDown')
  await drawn('Page 3').waitFor()
  await page.context().close()
})

test('a link that holds a score opens with no network, and none of it is sent to the server', async () => {
  const page = await openControlled()
  const link = scoreToLink({ ...odeToJoy(), title: 'From afar' }, address)
  const requested: string[] = []
  server.on('request', ({ url }) => requested.push(url ?? ''))
  const online = await (await browser.newContext()).newPage()
  await online.goto(link)
  await online.getByText('From a link. Not saved here.').waitFor()
  assert.equal(requested[0], '/gakufu/')
  assert.deepEqual(
    requested.filter((url) => url.includes('shared')),
    [],
  )
  await online.context().close()

  await page.context().setOffline(true)
  const offline = await page.context().newPage()
  await offline.goto(link)
  await offline.getByText('From a link. Not saved here.').waitFor()
  await offline.locator('.systems svg').first().waitFor()
  await page.context().close()
})

test('the built app asks no other site for anything', async () => {
  const context = await browser.newContext()
  const elsewhere: string[] = []
  context.on('request', (request) => {
    const { protocol, origin } = new URL(request.url())
    if (protocol.startsWith('http') && origin !== new URL(address).origin) {
      elsewhere.push(request.url())
    }
  })
  const page = await context.newPage()
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
  assert.deepEqual(elsewhere, [])
  await context.close()
})

// The files fetched when something first needs them, as a take, a sound, or a
// look does, that the server was asked for, without the part of each name
// that changes with its contents.
function askedLater(): string[] {
  return asked
    .filter((file) => file.startsWith('later/'))
    .map((file) => file.replace(/-[\w-]{8}\./, '.'))
    .toSorted()
}

// Plays a moment of a take into the score the page shows, by the microphone.
async function playIn(page: Page): Promise<void> {
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
  await openPanel(page, 'Play in')
  await page.getByLabel('From').selectOption('microphone')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('dialog').getByText('Playing in.').waitFor()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Stop' }).click()
}

const LISTENED = 'No notes heard. Add them, or record again.'

test('what hears chords is fetched when a take is first listened to, and from then on works with no network', async () => {
  asked.length = 0
  const page = await openControlled()
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await playIn(page)
  await page.getByText(LISTENED).waitFor()
  assert.deepEqual(askedLater(), [
    'later/group1-shard1of1.bin',
    'later/model.json',
    'later/tfjs-backend-wasm-simd.wasm',
    'later/transcribe.worker.js',
  ])
  await page.getByRole('link', { name: 'Back', exact: true }).click()
  await page.locator('.tools-screen').waitFor({ state: 'detached' })

  // The page reloads into the score it was showing.
  await page.context().setOffline(true)
  await page.reload()
  await playIn(page)
  await page.getByText(LISTENED).waitFor()
  await page.context().close()
})

test(
  'a take first listened to with no network says so, and is heard once there is one',
  skippedIn(
    ['firefox'],
    'Playwright takes the network from a page of Firefox and not from its service worker, which fetches for the page',
  ),
  async () => {
    const page = await openControlled()
    await page.getByRole('link', { name: /Ode to Joy/ }).click()
    await page.context().setOffline(true)
    await playIn(page)
    await page.getByText('Check the network, then try again.').waitFor()
    await page.context().setOffline(false)
    await page.getByRole('button', { name: 'Try again' }).click()
    await page.getByText(LISTENED).waitFor()
    await page.context().close()
  },
)

test(
  'a take is heard in a browser with no room to keep what hears it',
  chromiumOnly(
    'Only Chromium lets a test take away the room a site has to keep things',
  ),
  async () => {
    const page = await openControlled()
    await page.getByRole('link', { name: /Ode to Joy/ }).click()
    // The take is kept while there is still room for it, and is listened to
    // once there is none.
    await page.context().setOffline(true)
    await playIn(page)
    await page.getByText('Check the network, then try again.').waitFor()
    await page.context().setOffline(false)
    const browserSide = await page.context().newCDPSession(page)
    await browserSide.send('Storage.overrideQuotaForOrigin', {
      origin: new URL(address).origin,
      quotaSize: 1,
    })
    await page.getByRole('button', { name: 'Try again' }).click()
    await page.locator('.timeline').waitFor()
    assert.deepEqual(
      await page.evaluate(async () => {
        const kept = await caches.open('gakufu-kept')
        return (await kept.keys()).length
      }),
      0,
    )
    await page.context().close()
  },
)

const MINUET = fileURLToPath(
  new URL(
    '../../../../fixtures/pdf/bach-minuet-bwv-anh-120.pdf',
    import.meta.url,
  ),
)

// The reader's files the server was asked for.
function askedOfReader(): string[] {
  return asked.filter((file) => file.startsWith('reader/'))
}

// Opens Import PDF with the minuet chosen, ready for “Read”.
async function chooseMinuet(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('button', { name: 'Import PDF' }).click()
  await page.getByLabel('PDF or photos').setInputFiles(MINUET)
}

function pressRead(page: Page): Promise<void> {
  return page.getByRole('button', { name: 'Read', exact: true }).click()
}

// The reader has all it needs, and has found the staves of the page.
function readingBegun(page: Page): Promise<void> {
  return page.getByText('Reading page 1 of 1…').waitFor({ timeout: 300_000 })
}

// The reader's workers have ended, which a browser may tell a test a
// moment after the page ended them.
async function workersEnded(page: Page): Promise<void> {
  await Promise.all(
    page.workers().map((worker) => worker.waitForEvent('close')),
  )
}

// Cancels a reading, and waits until its workers have ended.
async function cancelReading(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Cancel' }).click()
  await workersEnded(page)
}

// On a busy machine the reader takes minutes to start and to read a page,
// where every other test has two for all it does.
const TIME_TO_READ = { timeout: 600_000 }

test(
  'a PDF is read in the page once “Read” is pressed, in a browser that can’t switch stacks in WebAssembly, with nothing fetched for it before, nothing asked of another origin, and nothing sent',
  TIME_TO_READ,
  async () => {
    asked.length = 0
    isWithoutSwitching = true
    const page = await openControlled()
    const elsewhere: string[] = []
    const sent: string[] = []
    await page.context().route('**', (route) => {
      const request = route.request()
      if (request.url().startsWith(address)) {
        if (request.method() !== 'GET') sent.push(request.url())
        return route.continue()
      }
      elsewhere.push(request.url())
      return route.abort()
    })
    await chooseMinuet(page)
    await page.getByText('Downloads 200 MB, once.').waitFor()
    assert.deepEqual(askedOfReader(), [])

    await pressRead(page)
    await page.locator('.systems svg').first().waitFor({ timeout: 600_000 })
    isWithoutSwitching = false
    // Its title and its composer are the words the PDF holds over the music.
    const score = await savedScore(page, 'Minuet in A minor')
    assert.equal(score.composer, 'Johann Sebastian Bach')
    assert.deepEqual(
      score.parts.map((part) => part.instrument),
      ['piano'],
    )
    assert.equal(score.measures.length, 30)
    const heads = score.parts
      .flatMap((part) => part.staves)
      .flatMap((staff) => staff.measures)
      .flatMap((measure) => measure.voices)
      .flatMap((voice) => voice.events)
      .reduce((sum, event) => sum + event.notes.length, 0)
    assert.equal(heads, 173)
    // The page it was read from is beside it, with a box for each measure.
    await page.getByRole('img', { name: 'Original page 1' }).waitFor()
    assert.equal(await page.locator('.source-page > div').count(), 30)
    // Tinted are the two that don't add up, the halves of the measure a
    // repeat sign divides, and the pickup, which may be a measure misread as
    // short. The last measure makes a whole one with it.
    assert.equal(await page.locator('.source-page > .unsure').count(), 3)
    assert.deepEqual(elsewhere, [])
    assert.deepEqual(sent, [])

    // What it fetched is kept: a second reading begins with no network.
    // The watching ends first: while its requests are watched, a browser
    // doesn't open the app with no network.
    await page.context().unrouteAll()
    await page.context().setOffline(true)
    await page.goto(address)
    await chooseMinuet(page)
    await pressRead(page)
    await readingBegun(page)
    await cancelReading(page)
    await page.context().close()
  },
)

test('“Cancel” ends the reader’s workers, and “Read” is there again with the file still chosen', async () => {
  const page = await openControlled()
  await chooseMinuet(page)
  await pressRead(page)
  await page.getByText('Fetching the reader…').waitFor()
  assert.ok(page.workers().length > 0)
  await cancelReading(page)
  await page.getByRole('button', { name: 'Read', exact: true }).waitFor()
  assert.equal(
    await page
      .getByLabel('PDF or photos')
      .evaluate((input: HTMLInputElement) => input.files?.[0]?.name),
    'bach-minuet-bwv-anh-120.pdf',
  )
  // Nothing is left that could still write a score.
  assert.equal(await page.getByRole('link', { name: /Minuet/ }).count(), 0)
  await page.context().close()
})

const SEGNET =
  'reader/homr-1.0.0/segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f.zip'

test('“Cancel” leaves off fetching what reads the music', async () => {
  const page = await openControlled()
  unending = SEGNET
  const within = { signal: AbortSignal.timeout(60_000) }
  const asked = once(unendingFetch, 'asked', within)
  const leftOff = once(unendingFetch, 'leftOff', within)
  await chooseMinuet(page)
  await pressRead(page)
  await asked
  await cancelReading(page)
  await leftOff
  unending = undefined
  await page.context().close()
})

test('a PDF that is damaged or locked with a password says so, and not that the network failed', async () => {
  const page = await openControlled()
  // What a password is asked for is known from the last part of a PDF, and
  // one that no password fits is as locked as any.
  const locked =
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n' +
    '2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n' +
    '3 0 obj\n<< /Filter /Standard /V 1 /R 2 /P -4 ' +
    `/O <${'11'.repeat(32)}> /U <${'22'.repeat(32)}> >>\nendobj\n` +
    'trailer\n<< /Root 1 0 R /Encrypt 3 0 R ' +
    `/ID [<${'33'.repeat(16)}> <${'33'.repeat(16)}>] /Size 4 >>\n%%EOF\n`
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('button', { name: 'Import PDF' }).click()
  for (const [name, content, said] of [
    ['cut.pdf', 'not a PDF', 'cut.pdf couldn’t be opened as a PDF.'],
    ['kept.pdf', locked, 'kept.pdf has a password.'],
  ] as const) {
    await page.getByLabel('PDF or photos').setInputFiles({
      name,
      mimeType: 'application/pdf',
      buffer: Buffer.from(content),
    })
    await pressRead(page)
    await page.getByRole('alert').getByText(said).waitFor()
  }
  await page.context().close()
})

test(
  'a reader that can’t be fetched says so, and reads once it can',
  TIME_TO_READ,
  async () => {
    const page = await openControlled()
    await chooseMinuet(page)
    refused = 'reader/homr-1.0.0/numbers_v1.zip'
    await pressRead(page)
    await page
      .getByRole('alert')
      .getByText('The reader didn’t load. Check the network, then “Read”.')
      .waitFor({ timeout: 300_000 })
    await workersEnded(page)
    refused = undefined
    await pressRead(page)
    await readingBegun(page)
    await cancelReading(page)
    await page.context().close()
  },
)

test(
  'a reading begins in a browser with no room to keep what reads',
  {
    ...TIME_TO_READ,
    ...chromiumOnly(
      'Only Chromium lets a test take away the room a site has to keep things',
    ),
  },
  async () => {
    const page = await openControlled()
    const browserSide = await page.context().newCDPSession(page)
    await browserSide.send('Storage.overrideQuotaForOrigin', {
      origin: new URL(address).origin,
      quotaSize: 1,
    })
    await chooseMinuet(page)
    await pressRead(page)
    await readingBegun(page)
    await cancelReading(page)
    assert.deepEqual(
      await page.evaluate(async () => {
        const kept = await caches.open('gakufu-kept')
        return (await kept.keys()).length
      }),
      0,
    )
    await page.context().close()
  },
)

const CUT_SHORT =
  'The browser stopped the reader. Close tabs, or use a computer.'

test(
  'a reading that the browser ended with the page is told of once, the next time the library is opened',
  chromiumOnly('Only Chromium lets a test end a page as a lack of memory does'),
  async () => {
    const page = await openControlled()
    const context = page.context()
    await chooseMinuet(page)
    await pressRead(page)
    await page.getByText('Fetching the reader…').waitFor()
    // Another page opened meanwhile has nothing to tell of.
    const other = await context.newPage()
    await other.goto(address)
    await other.getByRole('button', { name: 'Import', exact: true }).waitFor()
    assert.equal(await other.getByText(CUT_SHORT).count(), 0)

    const crashed = page.waitForEvent('crash')
    const browserSide = await context.newCDPSession(page)
    // Never answered, since there is no page left to answer.
    void browserSide.send('Page.crash').catch(() => undefined)
    await crashed
    await other.reload()
    await other.getByRole('alert').getByText(CUT_SHORT).waitFor()
    await other.reload()
    await other.getByRole('button', { name: 'Import', exact: true }).waitFor()
    assert.equal(await other.getByText(CUT_SHORT).count(), 0)
    await context.close()
  },
)

test('a reading that was cancelled, or left by loading the page again, is not told of as one the browser ended', async () => {
  const page = await openControlled()
  await chooseMinuet(page)
  await pressRead(page)
  await cancelReading(page)
  await page.reload()
  await chooseMinuet(page)
  assert.equal(await page.getByText(CUT_SHORT).count(), 0)
  await pressRead(page)
  await page.getByText('Fetching the reader…').waitFor()
  await page.reload()
  await page.getByRole('button', { name: 'Import', exact: true }).waitFor()
  assert.equal(await page.getByText(CUT_SHORT).count(), 0)
  await page.context().close()
})

test('over plain HTTP, where a browser has no locks and no service worker, a reading begins', async () => {
  const context = await browser.newContext()
  await context.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, 'locks')
    Reflect.deleteProperty(Navigator.prototype, 'serviceWorker')
  })
  const page = await context.newPage()
  await page.goto(address)
  await chooseMinuet(page)
  await pressRead(page)
  await page.getByText('Fetching the reader…').waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
  await cancelReading(page)
  await workersEnded(page)
  await context.close()
})

test('a browser older than the reader needs is told which would do, and nothing is fetched', async () => {
  const context = await browser.newContext()
  await context.addInitScript(() =>
    Reflect.deleteProperty(Promise, 'withResolvers'),
  )
  const page = await context.newPage()
  await page.goto(address)
  asked.length = 0
  await chooseMinuet(page)
  await pressRead(page)
  await page
    .getByRole('alert')
    .getByText('Needs Safari 17.4, Chrome 119, or newer. Or use the script.')
    .waitFor()
  assert.deepEqual(askedOfReader(), [])
  await context.close()
})

test('a device that says it has 1 GB of memory is told to use the script, and nothing is fetched', async () => {
  const context = await browser.newContext()
  await context.addInitScript(() =>
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 1 }),
  )
  const page = await context.newPage()
  await page.goto(address)
  asked.length = 0
  await chooseMinuet(page)
  await pressRead(page)
  await page
    .getByRole('alert')
    .getByText('Too little memory here. Use the script below, on a computer.')
    .waitFor()
  assert.deepEqual(askedOfReader(), [])
  await context.close()
})

test('a sound is fetched when it is first chosen, its recordings alone, and from then on is made ready as its score is opened and plays with no network', async () => {
  asked.length = 0
  const page = await openControlled()
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
  await openSounds(page)
  assert.deepEqual(askedLater(), [])

  await page
    .getByRole('button', { name: 'Baroque recorder, Loads 2.1 MB' })
    .click()
  const kept = () =>
    page.evaluate(async () => {
      const cache = await caches.open('gakufu-kept')
      return (await cache.keys()).map(({ url }) => new URL(url).pathname)
    })
  await keptFiles(page, '/sounds/baroque-recorder/', 12)
  // The twelve notes it is recorded at, from F4 to G6.
  assert.deepEqual(
    askedLater(),
    [65, 68, 70, 72, 74, 76, 78, 80, 82, 84, 86, 91].map(
      (note) => `later/sounds/baroque-recorder/${note}.wav`,
    ),
  )
  for (const path of await kept()) {
    assert.match(path, /^\/gakufu\/later\/sounds\/baroque-recorder\//)
  }
  await page.getByRole('button', { name: 'Close' }).click()

  // The page reloads into the score it was showing.
  await page.context().setOffline(true)
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  // It is made ready before anything is played.
  await recordingsReady(page, 'baroque-recorder')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: 'Pause' }).waitFor()
  assert.equal(await page.locator('.status .notice').count(), 0)
  await page.context().close()
})

test(
  'a sound first chosen with no network says so, and is fetched once it is chosen with one',
  skippedIn(
    ['firefox'],
    'Playwright takes the network from a page of Firefox and not from its service worker, which fetches for the page',
  ),
  async () => {
    const page = await openControlled()
    await page.getByRole('link', { name: /Ode to Joy/ }).click()
    await page.locator('.systems svg').first().waitFor()
    await openSounds(page)
    await page.context().setOffline(true)
    const flute = page.getByRole('button', { name: 'Flute, Loads 1.8 MB' })
    await flute.click()
    const refusal = page
      .getByRole('dialog', { name: 'Options' })
      .getByText('didn’t load. Check the network, then try again.')
    await refusal.waitFor()
    await page.context().setOffline(false)
    await flute.click()
    await refusal.waitFor({ state: 'hidden' })
    // Every recording, so that none is still asked for in the next test.
    const recordings = await readdir(join(dist, 'later/sounds/flute'))
    await keptFiles(page, '/sounds/flute/', recordings.length)
    await page.context().close()
  },
)

const TONES = fileURLToPath(
  new URL(
    '../../../../packages/soundfont/test/fixtures/tones.sf3',
    import.meta.url,
  ),
)

// Notes that the page has played from recordings.
function recordingsPlayed(page: Page): Promise<number> {
  return page.evaluate(() => Number(document.body.dataset.recordings ?? 0))
}

test('a sound of a soundfont is heard, chosen, and played, with only its reader fetched and nothing sent, and after a reload it plays with no network', async () => {
  asked.length = 0
  const sent: string[] = []
  const page = await openControlled()
  page.on('request', (request) => {
    if (request.method() !== 'GET') sent.push(request.url())
  })
  const count = () => {
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function startCounted(...when) {
      const { dataset } = document.body
      dataset.recordings = `${Number(dataset.recordings ?? 0) + 1}`
      start.apply(this, when)
    }
  }
  await page.addInitScript(count)
  await page.evaluate(count)
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
  await openSounds(page)
  assert.deepEqual(askedLater(), [])

  await page.locator('input[accept=".sf2,.sf3"]').setInputFiles(TONES)
  await page.getByRole('button', { name: 'Hear Reed', exact: true }).click()
  // The broken chord and the chord.
  await page.waitForFunction(() => document.body.dataset.recordings === '8')
  await page.getByRole('button', { name: 'Reed', exact: true }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForFunction(() => Number(document.body.dataset.recordings) > 8)
  assert.deepEqual(askedLater(), ['later/soundfonts/soundfonts.js'])
  assert.deepEqual(sent, [])
  await keptFiles(page, '/soundfonts/', 1)

  // The page reloads into the score it was showing.
  await page.context().setOffline(true)
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await recordingsPlayed(page), 0)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForFunction(() => Number(document.body.dataset.recordings) > 0)
  assert.equal(await page.locator('.status .notice').count(), 0)
  await page.context().close()
})

test('a sound one of whose recordings never came is fetched afresh after a reload', async () => {
  const page = await openControlled()
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
  await openSounds(page)
  const recordings = 'later/sounds/baroque-recorder'
  const [first] = await readdir(join(dist, recordings))
  unending = `${recordings}/${first}`
  const stalled = once(unendingFetch, 'asked', {
    signal: AbortSignal.timeout(30_000),
  })
  await page
    .getByRole('button', { name: 'Baroque recorder, Loads 2.1 MB' })
    .click()
  await stalled
  unending = undefined

  // The worker lives on, with the stalled file still on its way to it.
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  await openSounds(page)
  await page.getByRole('button', { name: 'Hear Baroque recorder' }).click()
  const panel = page.getByRole('dialog', { name: 'Options' })
  await panel.getByText('“Baroque recorder” is loading.').waitFor()
  await panel
    .getByText('“Baroque recorder” is loading.')
    .waitFor({ state: 'hidden', timeout: 60_000 })
  assert.equal(await panel.getByText('didn’t load').count(), 0)
  await page.context().close()
})

// Waits, for as long as the test runs, for what only the server knows.
async function until(t: TestContext, isSo: () => boolean): Promise<void> {
  while (!isSo()) await wait(20, undefined, { signal: t.signal })
}

// Has the page count the bytes of recordings that have reached it.
async function countBytes(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.bytesCome = 0
    const fetchFile = window.fetch
    window.fetch = async (...asked) => {
      const response = await fetchFile(...asked)
      const pieces = response.clone().body
      void pieces
        ?.pipeTo(
          new WritableStream({
            write: (piece: Uint8Array) => {
              window.bytesCome = (window.bytesCome ?? 0) + piece.length
            },
          }),
        )
        .catch(() => undefined)
      return response
    }
  })
}

// Moves on the clocks of the page and of its service worker, whose timers
// go by the time of day and are given time to look.
async function timePasses(page: Page, milliseconds: number): Promise<void> {
  const [worker] = page.context().serviceWorkers()
  assert.ok(worker)
  await worker.evaluate(async (ahead) => {
    const now = performance.now.bind(performance)
    performance.now = () => now() + ahead
    await new Promise((resolve) => setTimeout(resolve, 600))
  }, milliseconds)
  await page.clock.fastForward(milliseconds)
}

// Opens “This score” with the page's clock and the bytes that reach it in
// the test's hands, and the recorder's recordings sent as the test says.
async function openSlowRecorder(t: TestContext): Promise<{
  page: Page
  panel: Locator
  hear: Locator
}> {
  const page = await openControlled()
  firstBuildAfter(t)
  t.after(() => {
    slowFolder = undefined
  })
  slowFolder = RECORDER
  // A copy the browser kept by itself would hide what the worker keeps.
  isKept = false
  asked.length = 0
  await page.clock.install()
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
  await countBytes(page)
  await openSounds(page)
  const panel = page.getByRole('dialog', { name: 'Options' })
  const hear = page.getByRole('button', { name: 'Hear Baroque recorder' })
  return { page, panel, hear }
}

const RECORDER = 'later/sounds/baroque-recorder/'
const RECORDINGS = 12

// For a test that measures a page's work on a long score. It counts the
// page's own work alone, which a busy machine does not add to, but the test
// then takes minutes, so it has longer than the others to end in.
const measuringWork = {
  ...chromiumOnly('Only Chromium tells a test how long a page worked'),
  timeout: 300_000,
}

const inWorker = chromiumOnly(
  'Playwright reaches into a service worker only in Chromium',
)

test(
  'recordings that come slowly but steadily are waited for, though together they take minutes',
  inWorker,
  async (t) => {
    const { page, panel, hear } = await openSlowRecorder(t)
    await hear.click()
    const loading = panel.getByText('“Baroque recorder” is loading.')
    await loading.waitFor()
    // Two turns of half a minute to a file, for four files at a time.
    let sent = 0
    let whole = 0
    while (whole < RECORDINGS) {
      await until(t, () => sending.size > 0)
      await timePasses(page, 30_000)
      for (const slowly of [...sending]) {
        const { response, left } = slowly
        const piece = left.subarray(0, 90_000)
        slowly.left = left.subarray(piece.length)
        sent += piece.length
        if (slowly.left.length > 0) response.write(piece)
        else {
          sending.delete(slowly)
          whole += 1
          response.end(piece)
        }
      }
      await page.waitForFunction((bytes) => window.bytesCome === bytes, sent)
    }
    await loading.waitFor({ state: 'hidden' })
    assert.equal(await panel.getByText('didn’t load').count(), 0)
    await keptFiles(page, RECORDER, RECORDINGS)
    await page.context().close()
  },
)

// The same once one recording has come whole, and the others have stopped
// coming for so long that they were given up.
async function openPartOfRecorder(
  t: TestContext,
): ReturnType<typeof openSlowRecorder> {
  const opened = await openSlowRecorder(t)
  const { page, panel, hear } = opened
  await hear.click()
  await until(t, () => sending.size > 0)
  const [first] = sending
  assert.ok(first)
  first.response.end(first.left)
  await keptFiles(page, RECORDER, 1)
  await timePasses(page, 41_000)
  await panel.getByText('“Baroque recorder” didn’t load.').waitFor()
  await until(t, () => sending.size === 0)
  slowFolder = undefined
  asked.length = 0
  return opened
}

test(
  'a sound that came in part is not taken for whole with no network, and the next try fetches only the rest',
  inWorker,
  async (t) => {
    const { page, panel, hear } = await openPartOfRecorder(t)
    await page.context().setOffline(true)
    const failed = page.waitForEvent('requestfailed')
    await hear.click()
    await failed
    const refusal = panel.getByText('“Baroque recorder” didn’t load.')
    await refusal.waitFor()

    await page.context().setOffline(false)
    asked.length = 0
    await hear.click()
    await refusal.waitFor({ state: 'hidden' })
    await keptFiles(page, RECORDER, RECORDINGS)
    assert.equal(askedLater().length, RECORDINGS - 1)
    await page.context().close()
  },
)

test(
  'a newer build brings the rest of a sound that came in part',
  inWorker,
  async (t) => {
    firstBuildAfter(t)
    const { page } = await openPartOfRecorder(t)
    await publishNewer(page)
    await page.getByText('A newer Gakufu is ready.').waitFor()
    await keptFiles(page, RECORDER, RECORDINGS)
    assert.equal(askedLater().length, RECORDINGS - 1)
    await page.context().close()
  },
)

function inOneLine(text: string): string {
  return text.replaceAll(/\s+/g, ' ').trim()
}

test('what keeps scores at a place is fetched when its panel is first opened, not before, and opens again with no network', async () => {
  asked.length = 0
  const page = await openControlled()
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'Turn on syncing' }).waitFor()
  assert.deepEqual(askedLater(), [])

  await page.getByRole('button', { name: 'Turn on syncing' }).click()
  await page.getByLabel('Invite code').waitFor()
  assert.deepEqual(askedLater(), [
    'later/place/PlacePanel.js',
    'later/place/admin.js',
    'later/place/identity.js',
    'later/place/network.js',
    'later/place/panelParts.js',
    'later/place/qr.js',
    'later/place/reading.js',
    'later/place/roomWords.js',
    'later/place/standingWords.js',
    'later/place/syncing.js',
  ])

  await page.context().setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'Turn on syncing' }).click()
  await page.getByLabel('Invite code').waitFor()
  await page.context().close()
})

test('the licences, opened from Options, name every package in the app with the licence it came with', async () => {
  const page = await openControlled()
  asked.length = 0
  await page.getByRole('button', { name: 'Options' }).click()
  const [opened] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('link', { name: 'Licences' }).click(),
  ])
  await opened.waitForLoadState()
  // They are not among the files every visitor gets. This is read before
  // the page's words are, which take a while: Firefox goes on to ask for
  // the service worker's script again.
  assert.deepEqual(asked, ['licences.txt'])
  const licences = inOneLine(await opened.locator('body').innerText())

  // Some of the app itself, some of what hears chords, some of what reads
  // a PDF.
  const packages = await builtPackages()
  const names = packages.map((folder) => folder.split('node_modules/').at(-1))
  assert.ok(names.includes('react'))
  assert.ok(names.includes('@tensorflow/tfjs-core'))
  assert.ok(names.includes('pyodide'))
  for (const folder of packages) {
    const name = folder.split('node_modules/').at(-1) ?? folder
    assert.ok(licences.includes(name), `${name} is not named`)
    for (const file of await readdir(folder)) {
      if (!/^licen[cs]e/i.test(file) || file === 'licenses') continue
      const licence = inOneLine(await readFile(join(folder, file), 'utf8'))
      assert.ok(licences.includes(licence), `${name}'s licence is not there`)
    }
  }
  // What the reader's Python runs on is served as wheels, each a zip file
  // with its licences inside.
  const reader = join(dist, 'reader')
  const wheels = (await readdir(reader, { recursive: true })).filter((file) =>
    file.endsWith('.whl'),
  )
  assert.equal(wheels.length, 5)
  for (const wheel of wheels) {
    const inside = unzipSync(await readFile(join(reader, wheel)), {
      filter: ({ name }) =>
        /\.dist-info\/(licenses\/.+|LICEN[^/]*)$/.test(name),
    })
    for (const [name, licence] of Object.entries(inside)) {
      assert.ok(
        licences.includes(inOneLine(strFromU8(licence))),
        `${name} is not there`,
      )
    }
  }
  // The models, the runtimes' parts, the fonts, and the recordings are no
  // packages.
  for (const notice of [
    'Uses homr (https://github.com/liebharc/homr), licensed under AGPL-3.0',
    'homr model weights by the homr contributors, https://github.com/liebharc/homr, licensed under CC BY-SA 4.0',
    'Creative Commons Attribution-ShareAlike 4.0 International Public License',
    'Mozilla Public License Version 2.0',
    'Copyright (c) 2013–2025 Denis Pushkarev (zloirock.ru)',
    'PYTHON SOFTWARE FOUNDATION LICENSE VERSION 2',
    'Copyright (c) Microsoft Corporation',
    'The Foxit fonts, which PDF.js draws letters with',
    'Author: Alexander Holm',
    '"ClassicalGuitar-multisampled" by quartertone',
    'SAMPLES RELEASED UNDER [CC-BY 3.0]',
    'Copyright © 2000-2002, 2008 Frank Wen',
    'Copyright (C) 2012 Benjamin Gleitzman (gleitz@mit.edu)',
    'Versilian Community Sample Library by Versilian Studios LLC',
    'Copyright 2022 Spotify AB',
    'For XNNPACK software Copyright (c) Facebook, Inc. and its affiliates.',
    'with Reserved Font Name "Bravura".',
    'with Reserved Font Name "Academico".',
    'Copyright 2021 The Shippori Mincho Project Authors',
    'Copyright 2025, the Iosevka Project authors',
    'Copyright 2022 The Bricolage Grotesque Project Authors',
  ]) {
    assert.ok(licences.includes(notice), `“${notice}” is not there`)
  }
})

test('a first visit fetches the script it starts with once, and the page again for the next visit', async () => {
  asked.length = 0
  const page = await openControlled()
  const times = (name: RegExp) => asked.filter((file) => name.test(file)).length
  // The service worker keeps the copy the browser already has of a file
  // that is named after its content.
  assert.equal(times(/^assets\/start-.*\.js$/), 1)
  // The page has one name whatever it holds, so it is fetched afresh.
  assert.equal(times(/^index\.html$/), 2)
  await page.context().close()
})

test('the pictures a device takes when the app is installed are served, and not kept in every visitor’s browser', async () => {
  const page = await openControlled()
  const icon = 'icons/apple-touch.png'
  assert.equal(
    await page.evaluate(async (icon) => (await fetch(icon)).status, icon),
    200,
  )
  assert.equal(
    await page.evaluate(async (icon) => !!(await caches.match(icon)), icon),
    false,
  )
  await page.context().close()
})

test('what changed is the changelog, fetched when it is first opened, and opens again with no network', async () => {
  asked.length = 0
  const page = await openControlled()
  await page.getByRole('button', { name: 'Options' }).click()
  assert.deepEqual(askedLater(), [])
  await page.getByRole('button', { name: 'build dev' }).click()
  const changes = page.getByRole('dialog', { name: 'What changed' })
  await changes.getByLabel('New since').selectOption('Everything')
  assert.deepEqual(askedLater(), ['later/changelog/changelog.json'])

  // Every line of the file, by day, with the marks round a key taken off.
  const file = await readFile(
    fileURLToPath(new URL('../../../../CHANGELOG.md', import.meta.url)),
    'utf8',
  )
  const written = file
    .split('\n')
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).replaceAll('`', ''))
  assert.deepEqual(
    (await changes.getByRole('listitem').allTextContents()).toSorted(),
    written.toSorted(),
  )
  assert.ok(written.length > 100)

  await page.context().setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'build dev' }).click()
  await changes.getByRole('listitem').first().waitFor()
  await page.context().close()
})

test(
  'what changed says so with no network, when it was never opened before',
  skippedIn(
    ['firefox'],
    'Playwright takes the network from a page of Firefox and not from its service worker, which fetches for the page',
  ),
  async () => {
    const page = await openControlled()
    await page.context().setOffline(true)
    await page.getByRole('button', { name: 'Options' }).click()
    await page.getByRole('button', { name: 'build dev' }).click()
    const changes = page.getByRole('dialog', { name: 'What changed' })
    await changes
      .getByRole('alert')
      .getByText('The list didn’t load.')
      .waitFor()
    await page.keyboard.press('Escape')
    await page.context().setOffline(false)
    await page.getByRole('button', { name: 'Options' }).click()
    await page.getByRole('button', { name: 'build dev' }).click()
    await changes.getByRole('listitem').first().waitFor()
    await page.context().close()
  },
)

test("a look's font is fetched when the look is first worn, not before, and is there with no network", async () => {
  asked.length = 0
  const page = await openControlled()
  await page.getByRole('button', { name: 'Options' }).click()
  await page.locator('.miniature[data-look=riso] .mini-bar').waitFor()
  assert.deepEqual(askedLater(), [])
  await page.getByRole('radio', { name: 'Riso' }).check()
  await page.locator(':root[data-look=riso]').waitFor()
  const hasFont = () =>
    page.evaluate(async () => {
      await document.fonts.ready
      return document.fonts.check("1rem 'Bricolage Grotesque'")
    })
  assert.equal(await hasFont(), true)
  assert.deepEqual(askedLater(), [
    'later/bricolage-grotesque-latin-wght-normal/bricolage-grotesque-latin-wght-normal.woff2',
  ])

  await page.context().setOffline(true)
  await page.reload()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  assert.equal(await hasFont(), true)
  await page.context().close()
})

test('the font of a song’s words is fetched when a song is first opened, not before, and is there with no network', async () => {
  asked.length = 0
  const page = await openControlled()
  assert.deepEqual(askedLater(), [])
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('button', { name: 'Paste a tab' }).click()
  await page.getByLabel('Tab or chord sheet').fill(CHORD_SHEET)
  await page.getByRole('button', { name: 'Make it' }).click()
  await page.locator('.song .chord').first().waitFor()
  // The letters of most songs, plain and bold, and not those of the others.
  assert.deepEqual(askedLater().toSorted(), [
    'later/iosevka-charon-mono-latin-400-normal/iosevka-charon-mono-latin-400-normal.woff2',
    'later/iosevka-charon-mono-latin-700-normal/iosevka-charon-mono-latin-700-normal.woff2',
  ])

  await page.context().setOffline(true)
  await page.reload()
  await page.locator('.song .chord').first().waitFor()
  assert.equal(
    await page.evaluate(async () => {
      await document.fonts.ready
      return [...document.fonts]
        .filter(({ family }) => family.includes('Iosevka Charon Mono'))
        .filter(({ status }) => status === 'loaded').length
    }),
    2,
  )
  await page.context().close()
})

test('a font fetched before the service worker took over is there with no network', async () => {
  asked.length = 0
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.addInitScript(() =>
    localStorage.setItem('gakufu.settings', '{"look":"riso"}'),
  )
  await page.goto(address)
  await page.locator(':root[data-look=riso]').waitFor()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await keptFiles(page, 'bricolage-grotesque', 1)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  assert.equal(
    await page.evaluate(async () => {
      await document.fonts.ready
      return document.fonts.check("1rem 'Bricolage Grotesque'")
    }),
    true,
  )
  await context.close()
})

// The library is all a visit may need, so it is not kept waiting for the
// editor, the notation, or the music fonts. What it starts with is one file of
// 169,600 bytes now: more than the limit is to be looked at, and the limit moved
// only with a reason.
test('the scripts the page starts with are under 175,000 bytes gzipped', async () => {
  const page = await readFile(join(dist, 'index.html'), 'utf8')
  const scripts = [
    ...page.matchAll(/<script[^>]+src="([^"]+)"/g),
    ...page.matchAll(/<link rel="modulepreload"[^>]+href="([^"]+)"/g),
  ].map(([, address = '']) => address)
  assert.notEqual(scripts.length, 0)
  let bytes = 0
  for (const script of scripts) {
    bytes += gzipSync(await readFile(join(dist, script))).length
  }
  assert.ok(bytes < 175_000, `${bytes} bytes`)
})

test('the built app starts and draws a score with every other host refused, and asks none for anything', async () => {
  const context = await browser.newContext()
  const askedOfOthers: string[] = []
  const own = new URL(address).origin
  await context.route(
    (url) => url.protocol.startsWith('http') && url.origin !== own,
    (route) => {
      askedOfOthers.push(route.request().url())
      return route.abort('internetdisconnected')
    },
  )
  const page = await context.newPage()
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  // A notehead is a character of the music font.
  await page.locator('.systems .vf-notehead').first().waitFor()
  assert.deepEqual(askedOfOthers, [])
  await context.close()
})

// The build rewrites the stylesheet, so a colour that follows the choice
// on the development server may not follow it here.
test('the built page and its music are light or dark as chosen, or as the system is', async () => {
  const light = {
    ground: 'rgb(221, 219, 208)',
    ink: 'rgb(21, 21, 20)',
    accent: 'rgb(168, 58, 34)',
    music: 'none',
  }
  const dark = {
    ground: 'rgb(9, 9, 9)',
    ink: 'rgb(235, 232, 225)',
    accent: 'rgb(229, 98, 61)',
    // It is drawn in black, and turned over.
    music: 'invert(1) hue-rotate(180deg)',
  }
  for (const [system, chosen, shown] of [
    ['dark', 'Light', light],
    ['light', 'Dark', dark],
    ['light', 'Auto', light],
    ['dark', 'Auto', dark],
  ] as const) {
    const context = await browser.newContext({ colorScheme: system })
    const page = await context.newPage()
    await page.goto(address)
    await page.getByRole('link', { name: /Ode to Joy/ }).click()
    await page.locator('.systems svg').first().waitFor()
    await openOptions(page)
    await page.getByRole('radio', { name: chosen }).check()
    assert.deepEqual(
      await page.evaluate(() => {
        const style = (selector: string) => {
          const element = document.querySelector(selector)
          if (!element) throw new Error(`The page has no ${selector}`)
          return getComputedStyle(element)
        }
        return {
          ground: style('body').backgroundColor,
          ink: style('body').color,
          // The note that shows where a click would put one.
          accent: style('.ghost').backgroundColor,
          music: style('.systems svg').filter,
        }
      }),
      shown,
      `${chosen} on a ${system} system`,
    )
    await context.close()
  }
})

test('a script downloaded from Import PDF is the script, not the page', async () => {
  const page = await openControlled()
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('button', { name: 'Import PDF' }).click()
  await page.getByText('A script, for lyrics too').click()
  for (const [link, name, start] of [
    ['for Mac, Linux, or WSL', 'convert.sh', '#!/bin/sh'],
    ['for Windows', 'convert.ps1', '<#\n.SYNOPSIS'],
  ] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: link }).click(),
    ])
    assert.equal(download.suggestedFilename(), name)
    const text = await readFile(await download.path(), 'utf8')
    assert.equal(text.slice(0, start.length), start)
  }
  await page.context().close()
})

// Publishes the newer build in the place of the first, and has a page that
// the service worker controls ask for it, as it does when it is looked at.
async function publishNewer(page: Page): Promise<void> {
  served = newer
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    await registration?.update()
  })
}

test('a tab is told when a newer build is published, and reloads into it', async () => {
  const page = await openControlled()
  await page.setViewportSize({ width: 1400, height: 800 })
  await page.getByText('Pressing dev').waitFor()
  await publishNewer(page)
  await page.getByText('A newer Gakufu is ready.').waitFor()
  // What changed says so too, with what the newer build brings and the same
  // reload.
  await page.getByRole('button', { name: 'Pressing dev' }).click()
  const changes = page.getByRole('dialog', { name: 'What changed' })
  await changes.getByText('A newer Gakufu is ready.').waitFor()
  const brought = changes.getByRole('group').getByRole('listitem')
  await brought.first().waitFor()
  assert.deepEqual(await brought.allTextContents(), [
    'A change of the newer build.',
  ])
  await changes.getByRole('button', { name: 'Reload' }).click()
  await page.getByText('Pressing newer00').waitFor()
  served = dist
  await page.context().close()
})

test('a newer build is looked for from what changed, which says what was found', async () => {
  const page = await openControlled()
  await page.setViewportSize({ width: 1400, height: 800 })
  await page.getByRole('button', { name: 'Pressing dev' }).click()
  const changes = page.getByRole('dialog', { name: 'What changed' })
  const look = changes.getByRole('button', { name: 'Look for a newer one' })
  await look.click()
  await changes.getByText('This is the newest.').waitFor()
  // It may not hold the next time.
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Pressing dev' }).click()
  await changes.getByText('This is the newest.').waitFor({ state: 'detached' })

  // The server gives no answer that is a build.
  refused = 'sw.js'
  await look.click()
  await changes.getByText('No answer. Check the network.').waitFor()
  refused = undefined

  // A newer one that can't be fetched whole is not taken.
  served = newer
  refused = 'manifest.webmanifest'
  await look.click()
  await changes
    .getByText('The newer one didn’t load. Check the network.')
    .waitFor()
  refused = undefined

  // The keyboard goes from the look to the reload.
  await look.press('Enter')
  await changes.getByText('A newer Gakufu is ready.').waitFor()
  assert.equal(await focusedName(page), 'Reload')
  await page.keyboard.press('Enter')
  await page.getByText('Pressing newer00').waitFor()
  served = dist
  await page.context().close()
})

test(
  'a look for a newer build says that there is no network',
  skippedIn(
    ['firefox'],
    'Playwright takes the network from a page of Firefox and not from its service worker, which fetches for the page',
  ),
  async () => {
    const page = await openControlled()
    await page.setViewportSize({ width: 1400, height: 800 })
    await page.getByRole('button', { name: 'Pressing dev' }).click()
    await page.context().setOffline(true)
    await page.getByRole('button', { name: 'Look for a newer one' }).click()
    await page.getByText('No network.', { exact: true }).waitFor()
    await page.context().close()
  },
)

// The library on a phone, which its service worker controls.
async function openOnPhone(reducedMotion?: 'reduce'): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    ...(reducedMotion && { reducedMotion }),
  })
  const page = await context.newPage()
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  return page
}

// Where the row at the top and the list under it stand.
function rowAndList(page: Page): Promise<{ row: number; list: number }> {
  return page.evaluate(() => {
    const top = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect().top ?? 0
    return { row: top('.library > header'), list: top('.library > .rows') }
  })
}

const pullSign = (page: Page) => page.locator('.library > .pull')

async function pullIsOver(page: Page): Promise<void> {
  await page.locator('.pull:not([data-at])').waitFor({ state: 'attached' })
}

async function pullIs(page: Page, at: 'pulled' | 'far' | 'busy' | 'given') {
  await page.locator(`.pull[data-at='${at}']`).waitFor({ state: 'attached' })
}

const timesLookedFor = () => asked.filter((file) => file === 'sw.js').length

test(
  'the library pulled down goes with the finger under the row that stays, says by its arrow when letting go will do it, and let go sooner does nothing',
  chromiumOnly('only Chromium is told of a finger that is held'),
  async () => {
    const page = await openOnPhone()
    const before = await rowAndList(page)
    const lookedFor = timesLookedFor()
    const finger = await fingerOn(page)
    // Waits until the arrow has turned that way.
    const arrowTurned = (way: string) =>
      page.waitForFunction((way) => {
        const arrow = document.querySelector('.pull .icon')
        return arrow !== null && getComputedStyle(arrow).rotate === way
      }, way)
    await finger.down({ x: 195, y: 200 })
    await finger.by(0, 160)
    await pullIs(page, 'far')
    await arrowTurned('180deg')
    // Drawn up again it says that letting go does nothing now.
    await finger.by(0, -90)
    await pullIs(page, 'pulled')
    await arrowTurned('none')
    const pulled = await rowAndList(page)
    assert.equal(pulled.row, before.row)
    const down = pulled.list - before.list
    assert.ok(down > 20 && down < 60, `The list is ${down} pixels down`)
    await finger.up()
    await pullIsOver(page)
    assert.deepEqual(await rowAndList(page), before)
    assert.equal(timesLookedFor(), lookedFor)
    // No row was pressed.
    assert.equal(page.url(), address)
    await page.context().close()
  },
)

test(
  'a list that a finger scrolls to its top or its foot gives from there in the same motion and comes back, and a short one gives too',
  chromiumOnly('only Chromium is told of a finger that is held'),
  async () => {
    const page = await openOnPhone()
    const finger = await fingerOn(page)
    const before = await rowAndList(page)
    // All of it is in sight, and it gives upward under the row that stays.
    await finger.down({ x: 195, y: 500 })
    await finger.by(0, -200)
    await pullIs(page, 'given')
    const given = await rowAndList(page)
    assert.equal(given.row, before.row)
    assert.equal(Math.round(given.list - before.list), -80)
    await finger.up()
    await pullIsOver(page)
    assert.deepEqual(await rowAndList(page), before)

    // The row is at the foot of the screen, however low that is.
    await page.setViewportSize({ width: 390, height: 220 })
    const low = await rowAndList(page)
    await page.evaluate(() => document.body.scrollTo(0, 30))
    await finger.down({ x: 195, y: 90 })
    await finger.by(0, 120)
    await pullIs(page, 'pulled')
    assert.equal(await page.evaluate(() => document.body.scrollTop), 0)
    assert.ok((await rowAndList(page)).list > low.list)
    await finger.up()
    await pullIsOver(page)
    assert.deepEqual(await rowAndList(page), low)

    const foot = await page.evaluate(() => {
      document.body.scrollTo(0, document.body.scrollHeight)
      return document.body.scrollTop
    })
    const atFoot = await rowAndList(page)
    await finger.down({ x: 195, y: 150 })
    await finger.by(0, -60)
    await pullIs(page, 'given')
    assert.ok((await rowAndList(page)).list < atFoot.list)
    await finger.up()
    await pullIsOver(page)
    assert.deepEqual(await rowAndList(page), atFoot)
    assert.equal(await page.evaluate(() => document.body.scrollTop), foot)
    await page.context().close()
  },
)

test(
  'a finger that came down on the row at the foot, or goes sideways, pulls nothing',
  chromiumOnly('only Chromium is told of a finger that is held'),
  async () => {
    const page = await openOnPhone()
    await page.setViewportSize({ width: 390, height: 220 })
    const finger = await fingerOn(page)
    const isPulled = () => page.locator('.pull[data-at]').count()
    const before = await rowAndList(page)
    for (const [from, x, y] of [
      [{ x: 100, y: 185 }, 0, 30],
      [{ x: 100, y: 90 }, 150, 60],
    ] as const) {
      await finger.down(from)
      await finger.by(x, y)
      assert.equal(await isPulled(), 0)
      await finger.up()
    }
    assert.deepEqual(await rowAndList(page), before)
    await page.context().close()
  },
)

test(
  'the library pulled down far enough looks for a newer build, says how that ended, and offers one again without loading it',
  chromiumOnly('only Chromium is told of a finger that is held'),
  async (t) => {
    firstBuildAfter(t)
    const page = await openOnPhone()
    const before = await rowAndList(page)
    const pull = async () => {
      await pullIsOver(page)
      const finger = await fingerOn(page)
      await finger.down({ x: 195, y: 200 })
      await finger.by(0, 160)
      await finger.up()
    }
    await pull()
    await pullSign(page).getByText('Up to date.').waitFor()
    await pullIsOver(page)
    assert.deepEqual(await rowAndList(page), before)

    await page.context().setOffline(true)
    await pull()
    await pullSign(page).getByText('No network.', { exact: true }).waitFor()
    await page.context().setOffline(false)

    // A page that is loaded anew has no such mark.
    await page.evaluate(() => document.body.classList.add('not-loaded-anew'))
    served = newer
    await pull()
    await pullSign(page).getByText('A newer Gakufu is ready.').waitFor()
    const notice = page.locator('.update')
    await notice.getByRole('button', { name: 'Later' }).tap()
    await notice.waitFor({ state: 'detached' })
    await pull()
    await notice.getByRole('button', { name: 'Reload' }).waitFor()
    assert.equal(await page.locator('body.not-loaded-anew').count(), 1)
    await page.context().close()
  },
)

test(
  'with less motion asked for nothing of a pull moves by itself',
  chromiumOnly('only Chromium is told of a finger that is held'),
  async () => {
    const page = await openOnPhone('reduce')
    const finger = await fingerOn(page)
    const moving = () => page.evaluate(() => document.getAnimations().length)
    await finger.down({ x: 195, y: 200 })
    await finger.by(0, 160)
    await pullIs(page, 'far')
    assert.equal(await moving(), 0)
    await finger.up()
    await pullIs(page, 'busy')
    assert.equal(await moving(), 0)
    await pullSign(page).getByText('Up to date.').waitFor()
    assert.equal(await moving(), 0)
    await page.context().close()
  },
)

test('Refresh in Options does by a key what pulling the library down does', async (t) => {
  firstBuildAfter(t)
  const page = await openControlled()
  await page.getByRole('button', { name: 'Options' }).click()
  const refresh = page.getByRole('button', { name: 'Refresh' })
  const said = page.locator('.refresh-line').getByRole('status')
  await refresh.press('Enter')
  await said.getByText('Up to date.').waitFor()
  served = newer
  await refresh.press('Enter')
  await said.getByText('A newer Gakufu is ready.').waitFor()
  assert.equal(await focusedName(page), 'Refresh')
  await page.context().close()
})

test('a newer build is taken though a recording that was kept can’t be brought up to it', async () => {
  const page = await openControlled()
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
  await openSounds(page)
  // A changed recording has another name, so the browser has no copy of it
  // to give in the server's place: neither may it keep one of these.
  isKept = false
  await page.getByRole('button', { name: 'Flute, Loads 1.8 MB' }).click()
  // One recording is no longer kept, as if the newer build had changed it.
  await keptFiles(page, '/later/', 1)
  refused = await page.evaluate(async () => {
    const kept = await caches.open('gakufu-kept')
    const [first] = await kept.keys()
    if (!first) throw new Error('No recording is kept')
    await kept.delete(first)
    return new URL(first.url).pathname.replace('/gakufu/', '')
  })
  asked.length = 0
  await publishNewer(page)
  await page.getByText('A newer Gakufu is ready.').waitFor()
  assert.ok(asked.includes(refused))
  refused = undefined
  isKept = true
  served = dist
  await page.context().close()
})

const CHORD_SHEET = ['Amazing Grace', '', 'G        C', 'Amazing grace'].join(
  '\n',
)

const TAB = [
  'Two Notes',
  '',
  'e|-0---1---|',
  'B|---------|',
  'G|---------|',
  'D|---------|',
  'A|---------|',
  'E|---------|',
].join('\n')

// Opens Help, makes a song of a chord sheet and a score of a tab, and opens a
// score from a file, each from the library: the things there that fetch a part
// of the app when they are first done.
async function useEachLaterPart(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await page.getByRole('heading', { name: 'First things' }).waitFor()
  await page.keyboard.press('Escape')

  for (const [text, shown] of [
    [CHORD_SHEET, '.song .chord'],
    [TAB, '.systems .vf-tabnote'],
  ] as const) {
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await page.getByRole('button', { name: 'Paste a tab' }).click()
    await page.getByLabel('Tab or chord sheet').fill(text)
    await page.getByRole('button', { name: 'Make it' }).click()
    await page.locator(shown).first().waitFor()
    await page.getByRole('link', { name: 'Back to the library' }).click()
  }

  await page.locator('input[type=file]').setInputFiles({
    name: 'score.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile({ ...odeToJoy(), title: 'From a file' })),
  })
  await page.getByRole('heading', { name: 'From a file', level: 1 }).waitFor()
  await page.locator('.systems .vf-notehead').first().waitFor()
}

// The scripts of the first build that the newer one has under other names,
// so that the server has them no longer once the newer is published.
async function scriptsReplaced(): Promise<string[]> {
  const later = new Set(await readdir(join(newer, 'assets')))
  const first = await readdir(join(dist, 'assets'))
  return first.filter((file) => file.endsWith('.js') && !later.has(file))
}

// Has the server hand out the first build again, which a browser may keep,
// once a test that changed either is over, however it ended.
function firstBuildAfter(t: TestContext): void {
  t.after(() => {
    served = dist
    isKept = true
  })
}

for (const network of ['there', 'gone'] as const) {
  test(`a page left open goes on fetching parts of its own build after a newer one is published, with the network ${network}`, async (t) => {
    firstBuildAfter(t)
    const replaced = await scriptsReplaced()
    for (const part of ['Help', 'readers', 'guitarText', 'showing']) {
      assert.ok(
        replaced.some((file) => file.startsWith(`${part}-`)),
        `${part} is in ${replaced.join(', ')}`,
      )
    }
    // A copy the browser kept by itself would stand in for the server.
    isKept = false
    const page = await openControlled()
    await publishNewer(page)
    await page.getByText('A newer Gakufu is ready.').waitFor()
    if (network === 'gone') await page.context().setOffline(true)
    await useEachLaterPart(page)
    await page.context().close()
  })
}

test('the files of a build are dropped once no page of it is open', async (t) => {
  firstBuildAfter(t)
  const page = await openControlled()
  const versions = () =>
    page.evaluate(async () =>
      (await caches.keys()).filter((name) => name !== 'gakufu-kept'),
    )
  const [first] = await versions()
  assert.ok(first)
  await publishNewer(page)
  await page.getByText('A newer Gakufu is ready.').waitFor()
  assert.equal((await versions()).length, 2)
  await page.getByRole('button', { name: 'Reload' }).click()
  await page.getByText('Pressing newer00').waitFor()
  // The page of the first build is gone by the next time one is opened.
  await page.reload()
  await page.getByText('Pressing newer00').waitFor()
  await page.waitForFunction(
    async (first) => !(await caches.keys()).includes(first),
    first,
  )
  assert.equal((await versions()).length, 1)
  await page.context().close()
})

// A page of the built app with no service worker, as in a browser that
// refuses one.
async function openUncontrolled(): Promise<Page> {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  return page
}

function chooseScoreFile(page: Page): Promise<void> {
  return page.locator('input[type=file]').setInputFiles({
    name: 'score.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(odeToJoy())),
  })
}

test('a part of the app that the server has no longer, a newer build being there, says to reload', async (t) => {
  firstBuildAfter(t)
  isKept = false
  const page = await openUncontrolled()
  served = newer
  await chooseScoreFile(page)
  assert.equal(
    await page.getByRole('alert').textContent(),
    'score.gakufu could not be opened. Reload for the new build.',
  )
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  const help = page.getByRole('dialog', { name: 'Help' })
  assert.equal(
    await help.getByRole('alert').textContent(),
    'Reload for the new build.',
  )
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'Turn on syncing' }).click()
  assert.equal(
    await page.locator('#place').getByRole('alert').textContent(),
    'Reload for the new build.',
  )
  await page.context().close()
})

test('a part of the app that the network fails to bring says that, and is fetched once the network is back', async (t) => {
  firstBuildAfter(t)
  isKept = false
  const page = await openUncontrolled()
  await page.context().setOffline(true)
  await chooseScoreFile(page)
  assert.equal(
    await page.getByRole('alert').textContent(),
    'score.gakufu could not be opened. What reads files didn’t load. ' +
      'Check the network, then open it.',
  )
  await page.context().setOffline(false)
  await chooseScoreFile(page)
  await page.locator('.systems .vf-notehead').first().waitFor()
  await page.context().close()
})

// A piano piece of 333 measures, gone round or cut short until it has as
// many measures as asked for.
async function pieceOf(count: number): Promise<Score> {
  const file = new URL(
    '../../../../fixtures/musicxml/kralik-einleitung.mxl',
    import.meta.url,
  )
  const { score } = importMusicXml(readMxl(await readFile(file)), 'piece')
  const round = <T>(measures: T[]): T[] =>
    Array.from({ length: count }, (_, index) =>
      structuredClone(measures[index % measures.length] as T),
    )
  return {
    ...score,
    title: `${count} measures`,
    measures: round(score.measures),
    parts: score.parts.map((part) => ({
      ...part,
      staves: part.staves.map((staff) => ({ measures: round(staff.measures) })),
    })),
  }
}

declare global {
  interface Window {
    // How many bytes of recordings have reached the page, where a test
    // counts them.
    bytesCome?: number
    // How many times the page has asked its storage to store something,
    // and how many of those are stored.
    stores: { begun: number; done: number }
    holdWaits: (held: boolean) => void
  }
}

// Has a page count what it stores, so that a test can tell when a change
// has been saved, and keeps what the page would do after a wait from
// `holdWaits(true)` until `holdWaits(false)`, when its wait begins: a
// change is saved a moment after it is made. What the page does with no
// wait, as after a frame, is not kept, so the frames go on as they do.
function savesOnRequest(): void {
  const put = IDBObjectStore.prototype.put
  window.stores = { begun: 0, done: 0 }
  IDBObjectStore.prototype.put = function (...stored) {
    window.stores.begun += 1
    this.transaction.addEventListener(
      'complete',
      () => (window.stores.done += 1),
      { once: true },
    )
    return put.apply(this, stored)
  }
  const wait = window.setTimeout.bind(window)
  const kept: (() => void)[] = []
  let isHeld = false
  Object.assign(window, {
    setTimeout: (run: TimerHandler, delay?: number, ...given: unknown[]) => {
      const isAtOnce = delay === undefined || delay === 0
      if (!isHeld || isAtOnce) return wait(run, delay, ...given)
      kept.push(() => wait(run, delay, ...given))
      return 0
    },
  })
  window.holdWaits = (held) => {
    isHeld = held
    if (!held) for (const begin of kept.splice(0)) begin()
  }
}

// A score opened from a file and laid out, with its first note selected for
// editing, in a page that saves on request, in a window this high.
async function openToEdit(
  score: Score,
  height = 800,
): Promise<{ page: Page; session: CDPSession }> {
  const context = await browser.newContext({
    viewport: { width: 1280, height },
  })
  const page = await context.newPage()
  await page.addInitScript(savesOnRequest)
  await page.goto(address)
  await page.locator('input[type=file]').setInputFiles({
    name: 'score.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(score)),
  })
  await page.locator('.systems svg').first().waitFor()
  await laidOut(page)
  await page.keyboard.press('e')
  const session = await context.newCDPSession(page)
  await session.send('Performance.enable')
  return { page, session }
}

// Resolves once the page has shown a frame and has nothing left to do.
async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => setTimeout(resolve, 0)),
      ),
  )
}

// Keeps a change from being saved until `saved` is called, and gives how
// many times the page has asked its storage to store something so far.
function holdSaves(page: Page): Promise<number> {
  return page.evaluate(() => {
    window.holdWaits(true)
    return window.stores.begun
  })
}

// Lets a change made since `holdSaves` be saved, and waits until it is stored.
async function saved(page: Page, begun: number): Promise<void> {
  await page.evaluate(() => window.holdWaits(false))
  await page.waitForFunction(
    (begun) =>
      window.stores.begun > begun && window.stores.done === window.stores.begun,
    begun,
  )
}

// The milliseconds of a processor's time the page's main thread takes for
// a key that changes the score, from the press until the frame that shows
// it is done. It is the thread's own time: on a busy machine a thread waits
// for a processor, and the waiting is none of its work.
//
// What earlier presses left for the garbage collector is collected first.
// A change leaves megabytes, so a collection falls on every second or
// third press, and where two keys are pressed in turn that is the same key
// each time: its presses then pay for the other's too, and more in a long
// score, whose collections take longer.
//
// A change is saved a moment after it, and a save copies the whole score,
// which is none of what the key costs and is far more in a long score: on
// a busy machine the frame can come after the save has begun. So the save
// waits until the key's work is timed, and is stored before the next key.
async function workOf(
  { page, session }: { page: Page; session: CDPSession },
  key: string,
): Promise<number> {
  const threadTime = async () => {
    const { metrics } = await session.send('Performance.getMetrics')
    const seconds = metrics.find(({ name }) => name === 'ThreadTime')?.value
    return (seconds ?? NaN) * 1000
  }
  await session.send('HeapProfiler.collectGarbage')
  const begun = await holdSaves(page)
  const before = await threadTime()
  await page.keyboard.press(key)
  await settle(page)
  await settle(page)
  const took = (await threadTime()) - before
  await saved(page, begun)
  return took
}

// The middle one of some numbers: as many of them are over it as under.
function middle(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? NaN
}

// How many times the work of a pitch change in one line of music the same
// change may take in 1,000 measures. Some of the work is done for every
// measure, as the keys the lines are kept by are, and the long score's
// page has more on it: in ten runs on a busy machine it took between 1.44
// and 1.74 times the work. With the drawings not kept, so that each line
// near the screen is drawn again where the one line is, it took between
// 3.21 and 4.10 times.
const MOST_TIMES_THE_WORK = 2.5

// A window two screens high, which has more lines near it: so much the
// more is drawn again at each change when a drawing is not kept.
const TWO_SCREENS = 1600

// One time is held against another taken in turn with it, press by press,
// so a slow or busy machine slows both alike: no time is held to a number.
// Both scores are the same music, so that a line of one costs what a line
// of the other does: against a sparser score the denser one costs nearly
// twice as much to draw, whatever its length. The first 4 measures are one
// line of it in a window this wide.
test(
  'changing a pitch in a score of 1,000 measures takes no more than two and a half times the work it takes in its first line',
  measuringWork,
  async (t) => {
    const short = await openToEdit(await pieceOf(4), TWO_SCREENS)
    const long = await openToEdit(await pieceOf(1000), TWO_SCREENS)
    assert.equal(await short.page.locator('.systems .system').count(), 1)
    // How many times the short score's work the long one's was, for each
    // press of a key in the one and then the other.
    const times: number[] = []
    // The first changes run code the browser has not compiled yet.
    for (let round = -2; round < 8; round += 1) {
      for (const key of ['ArrowUp', 'ArrowDown']) {
        await short.page.bringToFront()
        const shortWork = await workOf(short, key)
        await long.page.bringToFront()
        const longWork = await workOf(long, key)
        if (round >= 0) times.push(longWork / shortWork)
      }
    }
    const seen = `${times.map((ratio) => ratio.toFixed(2)).join(', ')} times`
    t.diagnostic(seen)
    // A press that the machine slowed in one score and not the other is
    // far from the rest, on either side, and the middle one is not.
    assert.ok(middle(times) <= MOST_TIMES_THE_WORK, seen)
    await short.page.context().close()
    await long.page.context().close()
  },
)

test(
  'changing a pitch draws one system again, and no other',
  measuringWork,
  async () => {
    const { page } = await openToEdit(await pieceOf(1000))
    // The note is in a middle measure of its line: one at an end of a line
    // is also what its neighbour's ties and accidentals are drawn from. The
    // piece starts with a pickup, and its next measure with a rest.
    await page.keyboard.press(']')
    await page.keyboard.press(']')
    await settle(page)
    const drawn = () =>
      page.evaluate(() => {
        const systems = [...document.querySelectorAll('.systems .system > svg')]
        const before = systems.filter((svg) => svg.hasAttribute('data-seen'))
        for (const svg of systems) svg.setAttribute('data-seen', '')
        return { now: systems.length, anew: systems.length - before.length }
      })
    const { now } = await drawn()
    assert.ok(now > 1, `${now} systems are drawn`)
    await page.keyboard.press('ArrowUp')
    await settle(page)
    assert.deepEqual(await drawn(), { now, anew: 1 })
    await page.context().close()
  },
)

// The lines after the first screen are laid out while the page is idle.
// With that held off, only what a key asks for is laid out.
test(
  'moving to a measure past the lines laid out so far lays out the lines up to it, and not the rest of 1,000 measures',
  measuringWork,
  async () => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    })
    const page = await context.newPage()
    await page.addInitScript(() => {
      window.requestIdleCallback = () => 0
    })
    await page.goto(address)
    await page.locator('input[type=file]').setInputFiles({
      name: 'score.gakufu',
      mimeType: 'application/json',
      buffer: Buffer.from(scoreToFile(await pieceOf(1000))),
    })
    await page.locator('.systems svg').first().waitFor()
    await page.keyboard.press('e')
    const lines = page.locator('.systems .system')
    const atFirst = await lines.count()
    assert.ok(atFirst < 20, `${atFirst} lines at first`)
    for (let measure = 0; measure < 60; measure += 1) {
      await page.keyboard.press(']')
    }
    const asked = await lines.count()
    assert.ok(asked > atFirst, `${asked} lines after ${atFirst}`)
    assert.ok(asked < 40, `${asked} lines`)
    await context.close()
  },
)

// One thing a browser's trace says happened: a task run on a thread, or a
// thread's name.
type Traced = {
  name: string
  pid: number
  tid: number
  // How long a task took of its thread's own time, in microseconds.
  tdur?: number
  args?: { name?: string }
}

// The longest a single task of a page took while something was done to
// it, in milliseconds of its thread's own time. No key or tap is answered
// while a task runs. The time a thread waits for a processor on a busy
// machine is not counted: it is not the page's work.
async function longestTask(
  page: Page,
  act: () => Promise<void>,
): Promise<number> {
  await browser.startTracing(page, {
    categories: ['disabled-by-default-devtools.timeline'],
  })
  let traced: Buffer
  try {
    await act()
  } finally {
    traced = await browser.stopTracing()
  }
  const trace: { traceEvents: Traced[] } = JSON.parse(traced.toString())
  // The thread of each process that runs a page's script.
  const pages = new Set(
    trace.traceEvents
      .filter(({ args }) => args?.name === 'CrRendererMain')
      .map(({ pid, tid }) => `${pid} ${tid}`),
  )
  const tasks = trace.traceEvents.filter(
    ({ name, pid, tid, tdur }) =>
      name === 'RunTask' && tdur !== undefined && pages.has(`${pid} ${tid}`),
  )
  assert.notEqual(tasks.length, 0, 'The trace has no tasks of a page')
  return Math.max(...tasks.map(({ tdur = 0 }) => tdur / 1000))
}

// The longest task of a page while it opens a score from the library for
// the first time, from the click until every line is laid out.
async function longestTaskOpening(page: Page, title: RegExp): Promise<number> {
  await page.goto(address)
  const link = page.getByRole('link', { name: title })
  await link.waitFor()
  await settle(page)
  return longestTask(page, async () => {
    await link.click()
    await page.locator('.systems svg').first().waitFor()
    await laidOut(page)
  })
}

// The first lines of both scores fill a screen and are the same music, so
// what the long one adds is all that can make its longest task longer. It
// is held to twice the short one's, taken in turn with it on the same
// machine, and to no number: laying the long score out whole in one task
// took over ten times as long.
test(
  'opening a score of 1,000 measures for the first time holds the page no more than twice as long as opening its first 40',
  measuringWork,
  async (t) => {
    const { page } = await openToEdit(await pieceOf(40))
    const context = page.context()
    await page.goBack()
    await page.locator('input[type=file]').setInputFiles({
      name: 'score.gakufu',
      mimeType: 'application/json',
      buffer: Buffer.from(scoreToFile(await pieceOf(1000))),
    })
    await page.locator('.systems svg').first().waitFor()
    await page.close()
    // Each opening is the first in a page of its own. One opening of each
    // score with no longer task shows that the app has none of its own.
    const longest = { short: [] as number[], long: [] as number[] }
    for (let opening = 0; opening < 3; opening += 1) {
      for (const [name, title] of [
        ['short', '40 measures'],
        ['long', '1000 measures'],
      ] as const) {
        const fresh = await context.newPage()
        longest[name].push(
          await longestTaskOpening(fresh, new RegExp(`^${title}`)),
        )
        await fresh.close()
      }
    }
    const [short, long] = [
      Math.min(...longest.short),
      Math.min(...longest.long),
    ]
    const seen =
      `${longest.long.map(Math.round).join(', ')} ms against ` +
      `${longest.short.map(Math.round).join(', ')} ms`
    t.diagnostic(`longest tasks: ${seen}`)
    assert.ok(long <= 2 * short, seen)
    await context.close()
  },
)

// Every measure of both scores changes, and the first lines of both fill
// a screen with the same music. The lines of the long one that are away
// from the screen wait for the page to be idle. Its undo was seen to take
// from 1.5 to 2.5 times as long as the short one's, and from 5.5 to 11
// times with every line planned again in the one task, so four times tells
// the two apart.
test(
  'undoing a change to every measure of 1,000 holds the page no more than four times as long as undoing it in the first 40',
  measuringWork,
  async (t) => {
    const short = await openToEdit(await pieceOf(40))
    const long = await openToEdit(await pieceOf(1000))
    const longest = { short: [] as number[], long: [] as number[] }
    for (const [name, { page }] of [
      ['short', short],
      ['long', long],
    ] as const) {
      await page.bringToFront()
      await page.keyboard.press('Control+a')
      // The first change and undo run code the browser has not compiled yet.
      for (let round = -1; round < 3; round += 1) {
        const beforeChange = await holdSaves(page)
        await page.keyboard.press('Shift+X')
        await laidOut(page)
        await saved(page, beforeChange)
        const beforeUndo = await holdSaves(page)
        const took = await longestTask(page, async () => {
          await page.keyboard.press('Control+z')
          await settle(page)
        })
        if (round >= 0) longest[name].push(took)
        await laidOut(page)
        await saved(page, beforeUndo)
      }
    }
    const seen =
      `${longest.long.map(Math.round).join(', ')} ms against ` +
      `${longest.short.map(Math.round).join(', ')} ms`
    t.diagnostic(`longest tasks: ${seen}`)
    assert.ok(Math.min(...longest.long) <= 4 * Math.min(...longest.short), seen)
    await short.page.context().close()
    await long.page.context().close()
  },
)
