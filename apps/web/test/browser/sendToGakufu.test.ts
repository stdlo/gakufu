// “Send to Gakufu” as it is published, on a made-up page in the shape of the
// tab site's, and what the built app makes of what it sends.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer, type RequestListener, type Server } from 'node:http'
import { extname, join } from 'node:path'
import { after, afterEach, before, test } from 'node:test'
import { clipboardPermissions, launch } from '@gakufu/test-browser'
import type { Browser, Page } from 'playwright'
import { builtApp } from './builtApp.ts'

const PUBLISHED = 'https://stdlo.github.io/gakufu/'
const TAB_PAGE = '/tab/the-tea-towels/kettle-cups-chords-1000001'
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
}

const TEXT = [
  '[Intro]',
  'e|-0-----------3---|',
  'B|-----1-----------|',
  'G|---------0-------|',
  'D|-----------------|',
  'A|-----------------|',
  'E|-----------------|',
  '',
  '[Verse 1]',
  'G          Em',
  'Kettle on the morning stove',
  'C          D',
  'Sing until the cups are warm',
  '',
].join('\n')

const dist = builtApp()
let browser: Browser
const servers: Server[] = []
// The addresses of the built app and of the site with the made-up page.
let gakufu: string
let site: string
// Each request for a file of the app, with the page it says it is from.
const asked: { path: string | undefined; referer: string | undefined }[] = []

async function listen(answer: RequestListener): Promise<string> {
  const server = createServer(answer)
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const bound = server.address()
  if (!bound || typeof bound === 'string') throw new Error('No port')
  return `http://localhost:${bound.port}`
}

before(async () => {
  const app = await listen((request, response) => {
    const path = request.url
    asked.push({ path, referer: request.headers.referer })
    const file = path?.replace(/^\/gakufu\//, '') || 'index.html'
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
  gakufu = `${app}/gakufu/`
  const tabPage = await readFile(
    new URL(
      '../../../../packages/send-to-gakufu/test/tab-page.html',
      import.meta.url,
    ),
  )
  site = await listen((_, response) => {
    response.writeHead(200, { 'content-type': 'text/html' }).end(tabPage)
  })
  browser = await launch()
})

after(async () => {
  await browser?.close()
  for (const server of servers) server.close()
})

afterEach(async () => {
  await Promise.all(browser.contexts().map((context) => context.close()))
})

function published(file: string): Promise<string> {
  return readFile(join(dist, file), 'utf8')
}

// The script as it is published, but for the address of Gakufu, which is the
// built app's here.
async function script(file: string): Promise<string> {
  const code = await published(file)
  assert.ok(code.includes(PUBLISHED))
  return code.replaceAll(PUBLISHED, gakufu)
}

const USERSCRIPT = 'send-to-gakufu.user.js'
const BOOKMARKLET = 'send-to-gakufu.bookmarklet.txt'

async function openTabPage(path = TAB_PAGE): Promise<Page> {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  asked.length = 0
  const page = await context.newPage()
  await page.goto(site + path)
  return page
}

// What the form “Paste a tab” opened with.
async function filledIn(app: Page): Promise<Record<string, string>> {
  const form = app.getByRole('dialog', { name: 'Paste a tab' })
  await form.waitFor()
  const boxes = await form.locator('.field').all()
  const values = boxes.map(async (box) => [
    await box.locator('span').textContent(),
    await box.locator('input, textarea').inputValue(),
  ])
  return Object.fromEntries(await Promise.all(values))
}

const FILLED = {
  'Tab or chord sheet': TEXT,
  Title: 'Kettle & Cups',
  'Artist or composer': 'The Tea Towels',
  Tuning: 'E A D G B E',
  Capo: '2',
  Key: 'A',
}

test('the userscript adds a button that covers nothing and opens the tab in Gakufu, which makes a song of it with the page’s shapes', async () => {
  const page = await openTabPage()
  // Every request the tab's page makes from here on.
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  const heading = page.getByRole('heading', { name: 'Kettle & Cups' })
  await page.evaluate(await script(USERSCRIPT))
  const button = page.getByRole('button', { name: 'Open in Gakufu' })
  const buttonBox = await button.boundingBox()
  const headingBox = await heading.boundingBox()
  assert.ok(buttonBox && headingBox)
  assert.ok(buttonBox.y + buttonBox.height <= headingBox.y)

  const [app] = await Promise.all([page.waitForEvent('popup'), button.click()])
  assert.deepEqual(await filledIn(app), FILLED)
  // Neither the sheet nor the page it was taken from is in a request, though
  // Gakufu's own page is in the ones for its files.
  assert.deepEqual(asked[0], { path: '/gakufu/', referer: undefined })
  assert.equal(asked[1]?.referer, gakufu)
  assert.deepEqual(requests, [])
  assert.equal(app.url(), `${gakufu}#/`)
  await app
    .getByText('G 320033, Em 022000, C x32010, D xx0232', { exact: false })
    .waitFor()

  await app.getByRole('button', { name: 'Make it' }).click()
  const sheet = app.locator('.song .page')
  await sheet.getByRole('heading', { name: 'Kettle & Cups' }).waitFor()
  await sheet.locator('.heading').getByText('The Tea Towels').waitFor()
  await sheet.getByText('Key of A major · Capo 2').waitFor()
  assert.deepEqual(await sheet.locator('section .chord').allTextContents(), [
    ...['G', 'Em', 'C', 'D'],
  ])
  assert.match(
    (await sheet.locator('.riff').textContent()) ?? '',
    /^e\|-0-----------3---\|\nB\|-----1-----------\|\n/,
  )
  // The page's own G has its third finger on the second string, and not the
  // open string of the G that is known here.
  const strings = await sheet
    .getByRole('button', { name: 'Play G', exact: true })
    .locator('svg')
    .getAttribute('aria-label')
  assert.equal(strings, 'Frets 3 2 0 0 3 3')
})

test('the bookmark opens the tab in Gakufu when it is pressed', async () => {
  const page = await openTabPage()
  const address = await script(BOOKMARKLET)
  const [app] = await Promise.all([
    page.waitForEvent('popup'),
    page.evaluate((bookmark) => {
      location.href = bookmark
    }, address),
  ])
  assert.deepEqual(await filledIn(app), FILLED)
  assert.equal(page.url(), site + TAB_PAGE)
})

test('the bookmark’s code run by the Shortcuts app says when it is done, and leaves a link where no tab may open', async () => {
  const page = await openTabPage()
  const code = await script(BOOKMARKLET)
  await page.evaluate((script) => {
    window.open = () => null
    return new Promise<void>((resolve) => {
      new Function('completion', script)(resolve)
    })
  }, code)
  const [app] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('link', { name: 'Open in Gakufu' }).click(),
  ])
  assert.deepEqual(await filledIn(app), FILLED)
})

test('a page the script can take nothing from says why, and opens nothing', async () => {
  const page = await openTabPage('/tab/the-tea-towels/other-1000002')
  await page.evaluate(await script(USERSCRIPT))
  await page.getByRole('button', { name: 'Open in Gakufu' }).click()
  const message = page.getByRole('alert')
  await message.getByText('The page has changed.').waitFor()
  assert.equal(asked.length, 0)
  assert.equal(page.context().pages().length, 1)
  await message.getByRole('button', { name: 'Close' }).click()
  await message.waitFor({ state: 'detached' })
})

test('a browser too old to send a tab is told what to do instead', async () => {
  const page = await openTabPage()
  // Chrome before 103 has a compressor, but not for this format.
  await page.evaluate(() => {
    window.CompressionStream = class extends CompressionStream {
      constructor() {
        super('deflate')
        throw new TypeError('Unsupported format')
      }
    }
  })
  await page.evaluate(await script(USERSCRIPT))
  await page.getByRole('button', { name: 'Open in Gakufu' }).click()
  await page
    .getByRole('alert')
    .getByText('This browser is too old to send a tab.')
    .waitFor()
  assert.equal(page.context().pages().length, 1)
})

test('a tab that can’t be made ready to send says so, and leaves no empty tab open', async () => {
  const page = await openTabPage()
  await page.evaluate(() => {
    const read = Response.prototype.arrayBuffer
    Response.prototype.arrayBuffer = function failOnce() {
      Response.prototype.arrayBuffer = read
      return Promise.reject(new TypeError('The stream broke'))
    }
  })
  await page.evaluate(await script(USERSCRIPT))
  await page.getByRole('button', { name: 'Open in Gakufu' }).click()
  await page.getByRole('alert').getByText('The tab couldn’t be sent.').waitFor()
  assert.equal(page.context().pages().length, 1)
})

test('an address whose sheet did not arrive whole opens the library, which says so and works on', async () => {
  const page = await openTabPage()
  await page.goto(`${gakufu}#/sheet/1/abc`)
  await page
    .getByRole('alert')
    .getByText('The tab did not arrive whole.')
    .waitFor()
  assert.equal(page.url(), `${gakufu}#/`)
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
})

test('a bookmark’s address is one line in every browser, with nothing in it that an address has a use for', async () => {
  const address = await published(BOOKMARKLET)
  assert.match(address, /^javascript:void \(/)
  assert.doesNotMatch(address, /[%#\n]/)
  // Firefox keeps no bookmark whose address is longer than 65,536 characters.
  assert.ok(address.length < 10_000, `${address.length} characters`)
})

test('“Paste a tab” says how to bring a tab from its page, with the script and the bookmark’s code', async () => {
  const page = await openTabPage()
  await page.context().grantPermissions(clipboardPermissions, {
    origin: new URL(gakufu).origin,
  })
  await page.goto(gakufu)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('button', { name: 'Paste a tab' }).click()
  await page.getByText('Bring a tab from its page').click()
  const address = await published(BOOKMARKLET)
  assert.equal(
    await page
      .getByRole('link', { name: 'Send to Gakufu', exact: true })
      .getAttribute('href'),
    address,
  )
  await page.getByRole('button', { name: 'Copy the bookmark’s code' }).click()
  await page.getByText('The code is copied.').waitFor()
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    address,
  )
  const install = page.getByRole('link', { name: 'Install Send to Gakufu' })
  assert.equal(await install.getAttribute('href'), 'send-to-gakufu.user.js')
  assert.match(
    await published(USERSCRIPT),
    /^\/\/ ==UserScript==\n\/\/ @name +Send to Gakufu\n[^]*\/\/ @version +[\d.]+\n[^]*\/\/ ==\/UserScript==\n/,
  )
})
