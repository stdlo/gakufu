// The built app and a browser for the tests of one file. A file that
// imports this has both started before its tests and ended after them.

import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { after, afterEach, before } from 'node:test'
import { launch } from '@gakufu/test-browser'
import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  Page,
} from 'playwright'
import { builtApp } from './builtApp.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.wasm': 'application/wasm',
  '.mjs': 'text/javascript',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
}

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'

let server: Server
// Where the app is, for a page to go to.
export let address: string
let browser: Browser

async function start(): Promise<void> {
  const dist = builtApp()
  server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    const file = normalize(pathname.slice(1) || 'index.html')
    if (file.startsWith('..')) {
      response.writeHead(404).end()
      return
    }
    readFile(join(dist, file)).then(
      (body) =>
        response
          .writeHead(200, {
            'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
          })
          .end(body),
      () => response.writeHead(404).end(),
    )
  })
  // Its own port, so files that run at the same time share nothing. The
  // system gives one of five digits, so the address is as long in every
  // run, which a test that counts the characters of a link relies on.
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const bound = server.address()
  if (!bound || typeof bound === 'string') throw new Error('No port')
  address = `http://localhost:${bound.port}/`
  browser = await launch()
}

// With every test of a file left out by name, Node runs `after` while
// `before` is still at work, so `after` waits for what that starts: a
// browser left running would keep the file from ending.
let started: Promise<void> | undefined

before(() => {
  started = start()
  return started
})

after(async () => {
  await started
  await browser?.close()
  server?.close()
})

// A test's pages are closed when it ends, so the next has the browser to
// itself: every page left open keeps running the app.
afterEach(async () => {
  await Promise.all(browser.contexts().map((context) => context.close()))
})

// A fresh browser profile, so a test starts with an empty library. It has
// no service worker: these tests are of the app as it is while it is open,
// and `built.test.ts` has the worker's. A touch screen says it is an iPhone's
// unless a test names another device: the browser here runs on Linux, and a
// touch screen on Linux is taken for Android's.
export async function newContext(
  options: BrowserContextOptions = {},
): Promise<BrowserContext> {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    ...(options.hasTouch && { userAgent: IPHONE }),
    ...options,
  })
  // A chooser of files is caught only on a page that is listened to for one,
  // and on a slow machine a listener that is set as the chooser is asked for
  // comes too late.
  context.on('page', (page) => page.on('filechooser', () => undefined))
  return context
}

// Resolves once the library is on the page with what it holds listed, or
// says that it could not be opened. Its heading is there sooner, while the
// library is still being read: a row that is counted then, or looked for
// and not found, is not there yet.
export async function libraryListed(page: Page): Promise<void> {
  await page
    .locator('.library .column > :is(ul.rows, p.empty)')
    .or(page.getByText(/^The library could not be opened\./))
    .waitFor()
}
