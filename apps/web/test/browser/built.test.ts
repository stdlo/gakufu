// The built app as GitHub Pages serves it: from a folder of a server, with
// its service worker in control.

import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { build, type Plugin } from 'vite'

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
}

// Two builds of the app, and the one the server hands out now.
let dist: string
let newer: string
let served: string
// The folder of each package with code in the first build.
const packages = new Set<string>()
// Each file the server was asked for, in order.
const asked: string[] = []
let server: Server
let browser: Browser
let address: string

// Notes the packages whose code a build puts in the app.
function notePackages(): Plugin {
  return {
    name: 'note-packages',
    generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk') continue
        for (const id of Object.keys(file.modules)) {
          const [folder] = /^.*node_modules\/(@[^/]+\/)?[^/]+/.exec(id) ?? []
          if (folder) packages.add(folder)
        }
      }
    },
  }
}

before(async () => {
  dist = await mkdtemp(join(tmpdir(), 'gakufu-built-'))
  newer = await mkdtemp(join(tmpdir(), 'gakufu-newer-'))
  const root = fileURLToPath(new URL('../..', import.meta.url))
  await build({
    root,
    logLevel: 'silent',
    plugins: [notePackages()],
    worker: { plugins: () => [notePackages()] },
    build: { outDir: dist, emptyOutDir: true },
  })
  // The build names itself after the commit GitHub gives it.
  process.env.GITHUB_SHA = 'newer00'
  await build({
    root,
    logLevel: 'silent',
    build: { outDir: newer, emptyOutDir: true },
  })
  delete process.env.GITHUB_SHA
  served = dist
  server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    const file = normalize(pathname.replace(/^\/gakufu\//, '') || 'index.html')
    if (!pathname.startsWith('/gakufu/') || file.startsWith('..')) {
      response.writeHead(404).end()
      return
    }
    asked.push(file)
    readFile(join(served, file)).then(
      (body) =>
        response
          .writeHead(200, {
            'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
          })
          .end(body),
      () => response.writeHead(404).end(),
    )
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const bound = server.address()
  if (!bound || typeof bound === 'string') throw new Error('No port')
  address = `http://localhost:${bound.port}/gakufu/`
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    // The browser's own microphone for tests, given without asking.
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  })
})

after(async () => {
  await browser.close()
  server.close()
  await rm(dist, { recursive: true })
  await rm(newer, { recursive: true })
})

// A page of the built app that its service worker controls.
async function openControlled(): Promise<Page> {
  const context = await browser.newContext({ acceptDownloads: true })
  const page = await context.newPage()
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  return page
}

test('the built app opens again with no network', async () => {
  const page = await openControlled()
  await page.context().setOffline(true)
  await page.reload()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await page.context().close()
})

// The files only the transcriber needs that the server was asked for,
// without the part of each name that changes with its contents.
function askedLater(): string[] {
  return asked
    .filter((file) => file.startsWith('later/'))
    .map((file) => file.replace(/-[\w-]{8}\./, '.'))
    .toSorted()
}

// Opens the Play in panel of the score the page shows, set to record a
// take.
async function openRecordedTake(page: Page): Promise<void> {
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
  await page.getByRole('button', { name: 'Play in' }).click()
  await page.getByLabel('From').selectOption('recording')
}

test('what hears chords is fetched when a recorded take is first started, and from then on works with no network', async () => {
  asked.length = 0
  const page = await openControlled()
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await openRecordedTake(page)
  assert.deepEqual(askedLater(), [])

  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Recording. Press Stop').waitFor()
  assert.deepEqual(askedLater(), [
    'later/group1-shard1of1.bin',
    'later/model.json',
    'later/tfjs-backend-wasm-simd.wasm',
    'later/transcribe.worker.js',
  ])
  await page.getByRole('button', { name: 'Cancel' }).click()

  // The page reloads into the score it was showing.
  await page.context().setOffline(true)
  await page.reload()
  await openRecordedTake(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Recording. Press Stop').waitFor()
  await page.context().close()
})

test('a recorded take first started with no network says so, and starts once there is one', async () => {
  const page = await openControlled()
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await openRecordedTake(page)
  await page.context().setOffline(true)
  await page.getByRole('button', { name: 'Start' }).click()
  await page
    .getByText('Check the network, or reload the page, then press Start again.')
    .waitFor()
  await page.context().setOffline(false)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Recording. Press Stop').waitFor()
  await page.context().close()
})

test('a recorded take starts in a browser with no room to keep what hears it', async () => {
  const page = await openControlled()
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await openRecordedTake(page)
  const browserSide = await page.context().newCDPSession(page)
  await browserSide.send('Storage.overrideQuotaForOrigin', {
    origin: new URL(address).origin,
    quotaSize: 1,
  })
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByText('Recording. Press Stop').waitFor()
  assert.deepEqual(
    await page.evaluate(async () => {
      const kept = await caches.open('gakufu-kept')
      return (await kept.keys()).length
    }),
    0,
  )
  await page.context().close()
})

function inOneLine(text: string): string {
  return text.replaceAll(/\s+/g, ' ').trim()
}

test('the licences, opened from Options, name every package in the app with the licence it came with', async () => {
  const page = await openControlled()
  asked.length = 0
  await page.getByRole('button', { name: 'Options' }).click()
  const [opened] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('link', { name: 'Licences' }).click(),
  ])
  const licences = inOneLine(await opened.locator('body').innerText())
  // They are not among the files every visitor gets.
  assert.deepEqual(asked, ['licences.txt'])

  // Some of the app itself, some of what hears chords.
  const names = [...packages].map((folder) =>
    folder.split('node_modules/').at(-1),
  )
  assert.ok(names.includes('react'))
  assert.ok(names.includes('@tensorflow/tfjs-core'))
  for (const folder of packages) {
    const name = folder.split('node_modules/').at(-1) ?? folder
    assert.ok(licences.includes(name), `${name} is not named`)
    for (const file of await readdir(folder)) {
      if (!/^licen[cs]e/i.test(file) || file === 'licenses') continue
      const licence = inOneLine(await readFile(join(folder, file), 'utf8'))
      assert.ok(licences.includes(licence), `${name}'s licence is not there`)
    }
  }
  // The model, the runtime's parts, and the fonts are no packages.
  for (const notice of [
    'Copyright 2022 Spotify AB',
    'For XNNPACK software Copyright (c) Facebook, Inc. and its affiliates.',
    'with Reserved Font Name "Bravura".',
    'with Reserved Font Name "Academico".',
    'Copyright 2021 The Shippori Mincho Project Authors',
    'Copyright 2020 The Jost Project Authors',
    'Copyright 2022 The Bricolage Grotesque Project Authors',
  ]) {
    assert.ok(licences.includes(notice), `“${notice}” is not there`)
  }
  await page.context().close()
})

// The files fetched each by itself that the server was asked for, without
// the part of each name that changes with its contents.
function askedAlone(): string[] {
  return asked
    .filter((file) => file.startsWith('alone/'))
    .map((file) => file.replace(/-[\w-]{8}\./, '.'))
    .toSorted()
}

test('what changed is the changelog, fetched when it is first opened, and opens again with no network', async () => {
  asked.length = 0
  const page = await openControlled()
  await page.getByRole('button', { name: 'Options' }).click()
  assert.deepEqual(askedAlone(), [])
  await page.getByRole('button', { name: 'build dev' }).click()
  const changes = page.getByRole('dialog', { name: 'What changed' })
  await changes.getByRole('listitem').first().waitFor()
  assert.deepEqual(askedAlone(), ['alone/CHANGELOG.md'])

  // Every heading and every line of the file, in its order, with the
  // marks round a key taken off.
  const file = await readFile(
    fileURLToPath(new URL('../../../../CHANGELOG.md', import.meta.url)),
    'utf8',
  )
  const written = file
    .split('\n')
    .filter((line) => /^(##|###|-) /.test(line))
    .map((line) => line.replace(/^\S+ /, '').replaceAll('`', ''))
  assert.deepEqual(
    await changes.locator('h3, h4, li').allTextContents(),
    written,
  )
  assert.ok(written.length > 100)

  await page.context().setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'build dev' }).click()
  await changes.getByRole('listitem').first().waitFor()
  await page.context().close()
})

test('what changed says so with no network, when it was never opened before', async () => {
  const page = await openControlled()
  await page.context().setOffline(true)
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'build dev' }).click()
  const changes = page.getByRole('dialog', { name: 'What changed' })
  await changes
    .getByRole('alert')
    .getByText('The list of changes could not be fetched.')
    .waitFor()
  await page.keyboard.press('Escape')
  await page.context().setOffline(false)
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'build dev' }).click()
  await changes.getByRole('listitem').first().waitFor()
  await page.context().close()
})

test("a look's font is fetched when the look is first worn, not before, and is there with no network", async () => {
  asked.length = 0
  const page = await openControlled()
  await page.getByRole('button', { name: 'Options' }).click()
  await page.locator('.miniature[data-look=treatise] .mini-bar').waitFor()
  assert.deepEqual(askedAlone(), [])
  await page.getByRole('radio', { name: 'Treatise' }).check()
  await page.locator(':root[data-look=treatise]').waitFor()
  const hasFont = () =>
    page.evaluate(async () => {
      await document.fonts.ready
      return document.fonts.check('1rem Jost')
    })
  assert.equal(await hasFont(), true)
  assert.deepEqual(askedAlone(), ['alone/jost-latin-wght-normal.woff2'])

  await page.context().setOffline(true)
  await page.reload()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  assert.equal(await hasFont(), true)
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
  await page.evaluate(async () => {
    const kept = await caches.open('gakufu-kept')
    for (;;) {
      const files = (await kept.keys()).map(({ url }) => url)
      if (files.some((url) => url.includes('bricolage-grotesque'))) return
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  })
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
    ['light', 'As the system', light],
    ['dark', 'As the system', dark],
  ] as const) {
    const context = await browser.newContext({ colorScheme: system })
    const page = await context.newPage()
    await page.goto(address)
    await page.getByRole('link', { name: /Ode to Joy/ }).click()
    await page.locator('.systems svg').first().waitFor()
    await page.getByRole('button', { name: 'Options' }).click()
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
  await page.getByRole('button', { name: 'Import PDF' }).click()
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

test('a tab is told when a newer build is published, and reloads into it', async () => {
  const page = await openControlled()
  await page.setViewportSize({ width: 1400, height: 800 })
  await page.getByText('Pressing dev').waitFor()
  served = newer
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    await registration?.update()
  })
  await page.getByText('A newer Gakufu is ready.').waitFor()
  // What changed says so too, with the same reload.
  await page.getByRole('button', { name: 'Pressing dev' }).click()
  const changes = page.getByRole('dialog', { name: 'What changed' })
  await changes.getByText('A newer Gakufu is ready.').waitFor()
  await changes.getByRole('button', { name: 'Reload' }).click()
  await page.getByText('Pressing newer00').waitFor()
  served = dist
  await page.context().close()
})
