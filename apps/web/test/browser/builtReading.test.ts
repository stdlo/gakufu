// Reading a PDF in the built app: cancelling, what can't be read or
// fetched, and the browsers it begins in.

import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import { chromiumOnly } from '@gakufu/test-browser'
import {
  CUT_SHORT,
  SEGNET,
  TIME_TO_READ,
  address,
  asked,
  askedOfReader,
  browser,
  cancelReading,
  chooseMinuet,
  openControlled,
  pressRead,
  readingBegun,
  site,
  unendingFetch,
  workersEnded,
} from './builtSite.ts'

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

test('“Cancel” leaves off fetching what reads the music', async () => {
  const page = await openControlled()
  site.unending = SEGNET
  const within = { signal: AbortSignal.timeout(60_000) }
  const asked = once(unendingFetch, 'asked', within)
  const leftOff = once(unendingFetch, 'leftOff', within)
  await chooseMinuet(page)
  await pressRead(page)
  await asked
  await cancelReading(page)
  await leftOff
  site.unending = undefined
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
