// The built app as GitHub Pages serves it: from a folder of a server, with
// its service worker in control.

import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { build } from 'vite'

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
}

// Two builds of the app, and the one the server hands out now.
let dist: string
let newer: string
let served: string
let server: Server
let browser: Browser
let address: string

before(async () => {
  dist = await mkdtemp(join(tmpdir(), 'gakufu-built-'))
  newer = await mkdtemp(join(tmpdir(), 'gakufu-newer-'))
  const root = fileURLToPath(new URL('../..', import.meta.url))
  await build({
    root,
    logLevel: 'silent',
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

// The build rewrites the stylesheet, so a colour that follows the choice
// on the development server may not follow it here.
test('a theme chosen against the system one colours the whole built page', async () => {
  for (const [system, chosen, ground, ink] of [
    ['dark', 'Light', 'rgb(221, 219, 208)', 'rgb(21, 21, 20)'],
    ['light', 'Dark', 'rgb(9, 9, 9)', 'rgb(235, 232, 225)'],
  ] as const) {
    const context = await browser.newContext({ colorScheme: system })
    const page = await context.newPage()
    await page.goto(address)
    await page.getByRole('button', { name: 'Options' }).click()
    await page.getByText(chosen, { exact: true }).click()
    assert.deepEqual(
      await page.evaluate(() => {
        const { backgroundColor, color } = getComputedStyle(document.body)
        return { ground: backgroundColor, ink: color }
      }),
      { ground, ink },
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
  await page.getByRole('button', { name: 'Reload' }).click()
  await page.getByText('Pressing newer00').waitFor()
  served = dist
  await page.context().close()
})
