// The built app with no network: what opens again, what was kept for it,
// and what hears a take.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { odeToJoy } from '@gakufu/core'
import { scoreToLink } from '@gakufu/core/link'
import { chromiumOnly, skippedIn } from '@gakufu/test-browser'
import { printedPdf } from './madeBook.ts'
import { soundFile } from './soundFile.ts'
import {
  LISTENED,
  address,
  asked,
  askedLater,
  askedOfReader,
  browser,
  openControlled,
  playIn,
  server,
} from './builtSite.ts'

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
