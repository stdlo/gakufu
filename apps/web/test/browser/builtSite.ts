// What the tests of the built app share: the app as GitHub Pages serves it,
// from a folder of a server that a test can have fail, with its service
// worker in control.

import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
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
import { after, before, type TestContext } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { odeToJoy, scoreToFile } from '@gakufu/core'
import { chromiumOnly, launch, microphoneAllowed } from '@gakufu/test-browser'
import type { Browser, Locator, Page } from 'playwright'
import { build } from 'vite'
import type { Changelog } from '../../src/changelog.ts'
import { builtApp } from './builtApp.ts'
import { openPanel, openSounds } from './editorPage.ts'
import { chooseInImport } from './madeBook.ts'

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

// The run's build of the app.
export const dist = builtApp()

// Each file the server was asked for, in order.
export const asked: string[] = []

// What the server does for now, which a test changes and the file's next
// test finds as it was left.
export const site = {
  // The build that is handed out.
  served: dist,
  // A file that is refused, as a server that is down refuses all of them.
  refused: undefined as string | undefined,
  // A file that is never answered for, its connection cut as by a network that
  // fails.
  cutOff: undefined as string | undefined,
  // Whether a browser may keep what it is sent, as GitHub Pages lets it for
  // ten minutes.
  isKept: true,
  // A file that is begun and never ended.
  unending: undefined as string | undefined,
  // A folder whose files come only as fast as the test sends them.
  slowFolder: undefined as string | undefined,
  // Whether what reads a PDF runs with no way to switch stacks in
  // WebAssembly, as in Safari before 27.
  isWithoutSwitching: false,
}

// Says when the browser asks for the unending file, and when it leaves off
// fetching it.
export const unendingFetch = new EventEmitter<{ asked: []; leftOff: [] }>()

// Those of the slow folder's files that are on their way, each with what is
// still to be sent.
type Sending = { response: ServerResponse; left: Buffer }

export const sending = new Set<Sending>()

const NO_SWITCHING =
  'delete WebAssembly.Suspending; delete WebAssembly.promising;\n'

export let server: Server

export let browser: Browser

export let address: string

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

// A later build of the app, made the first time a test asks for it: a file
// whose tests publish no newer build makes none.
let newer: Promise<string> | undefined

export function newerBuild(): Promise<string> {
  newer ??= buildNewer()
  return newer
}

async function buildNewer(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-newer-'))
  // The build names itself after the commit GitHub gives it.
  process.env.GITHUB_SHA = 'newer00'
  await build({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    logLevel: 'silent',
    build: {
      outDir: folder,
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
  await bringChange(folder, 'A change of the newer build.')
  return folder
}

before(async () => {
  server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    const file = normalize(pathname.replace(/^\/gakufu\//, '') || 'index.html')
    if (!pathname.startsWith('/gakufu/') || file.startsWith('..')) {
      response.writeHead(404).end()
      return
    }
    asked.push(file)
    if (file === site.refused) {
      response.writeHead(503).end()
      return
    }
    if (file === site.cutOff) {
      response.destroy()
      return
    }
    if (file === site.unending) {
      unendingFetch.emit('asked')
      response.on('close', () => unendingFetch.emit('leftOff'))
      response.writeHead(200).write(new Uint8Array(100_000))
      return
    }
    readFile(join(site.served, file)).then(
      (body) => {
        response.writeHead(200, {
          'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
          'cache-control': site.isKept ? 'max-age=600' : 'no-store',
        })
        if (site.isWithoutSwitching && file.startsWith('reader/readPages')) {
          response.write(NO_SWITCHING)
        }
        if (site.slowFolder && file.startsWith(site.slowFolder)) {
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
  if (newer) await rm(await newer, { recursive: true })
})

// A page of the built app that its service worker controls.
export async function openControlled(): Promise<Page> {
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
export async function keptFiles(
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

// The files fetched when something first needs them, as a take, a sound, or a
// look does, that the server was asked for, without the part of each name
// that changes with its contents.
export function askedLater(): string[] {
  return asked
    .filter((file) => file.startsWith('later/'))
    .map((file) => file.replace(/-[\w-]{8}\./, '.'))
    .toSorted()
}

// Plays a moment of a take into the score the page shows, by the microphone.
export async function playIn(page: Page): Promise<void> {
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
  await openPanel(page, 'Play in')
  await page.getByLabel('From').selectOption('microphone')
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('dialog').getByText('Playing in.').waitFor()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Stop' }).click()
}

export const LISTENED = 'No notes heard. Add them, or record again.'

const MINUET = fileURLToPath(
  new URL(
    '../../../../fixtures/pdf/bach-minuet-bwv-anh-120.pdf',
    import.meta.url,
  ),
)

// The reader's files the server was asked for.
export function askedOfReader(): string[] {
  return asked.filter((file) => file.startsWith('reader/'))
}

// Opens Import with the minuet chosen, ready for “Read the notes”.
export async function chooseMinuet(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await chooseInImport(page, MINUET)
}

export function pressRead(page: Page): Promise<void> {
  return page.getByRole('button', { name: 'Read the notes' }).click()
}

// The reader has all it needs, and has found the staves of the page.
export function readingBegun(page: Page): Promise<void> {
  return page.getByText('Reading page 1 of 1…').waitFor({ timeout: 300_000 })
}

// The reader's workers have ended, which a browser may tell a test a
// moment after the page ended them.
export async function workersEnded(page: Page): Promise<void> {
  await Promise.all(
    page.workers().map((worker) => worker.waitForEvent('close')),
  )
}

// Cancels a reading, and waits until its workers have ended.
export async function cancelReading(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Cancel' }).click()
  await workersEnded(page)
}

// On a busy machine the reader takes minutes to start and to read a page,
// where every other test has two for all it does.
export const TIME_TO_READ = { timeout: 600_000 }

export const SEGNET =
  'reader/homr-1.0.0/segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f.zip'

export const CUT_SHORT =
  'The browser stopped the reader. Close tabs, or use a computer.'

export const TONES = fileURLToPath(
  new URL(
    '../../../../packages/soundfont/test/fixtures/tones.sf3',
    import.meta.url,
  ),
)

// Notes that the page has played from recordings.
export function recordingsPlayed(page: Page): Promise<number> {
  return page.evaluate(() => Number(document.body.dataset.recordings ?? 0))
}

// Waits, for as long as the test runs, for what only the server knows.
export async function until(
  t: TestContext,
  isSo: () => boolean,
): Promise<void> {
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
export async function timePasses(
  page: Page,
  milliseconds: number,
): Promise<void> {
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
export async function openSlowRecorder(t: TestContext): Promise<{
  page: Page
  panel: Locator
  hear: Locator
}> {
  const page = await openControlled()
  firstBuildAfter(t)
  t.after(() => {
    site.slowFolder = undefined
  })
  site.slowFolder = RECORDER
  // A copy the browser kept by itself would hide what the worker keeps.
  site.isKept = false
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

export const RECORDER = 'later/sounds/baroque-recorder/'

export const RECORDINGS = 12

export const inWorker = chromiumOnly(
  'Playwright reaches into a service worker only in Chromium',
)

// The same once one recording has come whole, and the others have stopped
// coming for so long that they were given up.
export async function openPartOfRecorder(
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
  site.slowFolder = undefined
  asked.length = 0
  return opened
}

export function inOneLine(text: string): string {
  return text.replaceAll(/\s+/g, ' ').trim()
}

// Publishes the newer build in the place of the first, and has a page that
// the service worker controls ask for it, as it does when it is looked at.
export async function publishNewer(page: Page): Promise<void> {
  site.served = await newerBuild()
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    await registration?.update()
  })
}

// The library on a phone, which its service worker controls.
export async function openOnPhone(reducedMotion?: 'reduce'): Promise<Page> {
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
export function rowAndList(page: Page): Promise<{ row: number; list: number }> {
  return page.evaluate(() => {
    const top = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect().top ?? 0
    return { row: top('.library > header'), list: top('.library > .rows') }
  })
}

export const pullSign = (page: Page) => page.locator('.library > .pull')

export async function pullIsOver(page: Page): Promise<void> {
  await page.locator('.pull:not([data-at])').waitFor({ state: 'attached' })
}

export async function pullIs(
  page: Page,
  at: 'pulled' | 'far' | 'busy' | 'given',
) {
  await page.locator(`.pull[data-at='${at}']`).waitFor({ state: 'attached' })
}

export const timesLookedFor = () =>
  asked.filter((file) => file === 'sw.js').length

export const CHORD_SHEET = [
  'Amazing Grace',
  '',
  'G        C',
  'Amazing grace',
].join('\n')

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
export async function useEachLaterPart(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await page.getByRole('heading', { name: 'The library' }).waitFor()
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
export async function scriptsReplaced(): Promise<string[]> {
  const later = new Set(await readdir(join(await newerBuild(), 'assets')))
  const first = await readdir(join(dist, 'assets'))
  return first.filter((file) => file.endsWith('.js') && !later.has(file))
}

// Has the server hand out the first build again, all of it, which a browser may
// keep, once a test that changed any of that is over, however it ended.
export function firstBuildAfter(t: TestContext): void {
  t.after(() => {
    site.served = dist
    site.isKept = true
    site.cutOff = undefined
  })
}

// A page of the built app with no service worker, as in a browser that
// refuses one.
export async function openUncontrolled(): Promise<Page> {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  return page
}

export function chooseScoreFile(page: Page): Promise<void> {
  return page.locator('input[type=file]').setInputFiles({
    name: 'score.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(odeToJoy())),
  })
}

declare global {
  interface Window {
    // How many bytes of recordings have reached the page, where a test
    // counts them.
    bytesCome?: number
  }
}
