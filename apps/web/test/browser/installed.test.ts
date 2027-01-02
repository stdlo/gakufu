// The app installed as Chrome and Edge install it, in windows of its own: what
// its files and the shortcuts on its icon open.

import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { odeToJoy, scoreToFile } from '@gakufu/core'
import { chromiumOnly, launchIn } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { address, libraryListed } from './app.ts'
import { popoversOpen } from './editorPage.ts'

const INSTALLS = chromiumOnly('Only Chromium can be made to install an app.')

const MUSIC_XML = fileURLToPath(
  new URL(
    '../../../../fixtures/expected/scores/every-key.musicxml',
    import.meta.url,
  ),
)

// Installs the app, in a browser whose profile is on the disk, as no other can
// have one installed. The system is what then starts it.
async function install(context: TestContext) {
  const profile = await mkdtemp(join(tmpdir(), 'gakufu-profile-'))
  const browser = await launchIn(profile)
  context.after(async () => {
    await browser.close()
    await rm(profile, { recursive: true })
  })
  const tab = await browser.newPage()
  await tab.goto(address)
  await libraryListed(tab)
  const system = await browser.newCDPSession(tab)
  const app = { manifestId: address }
  await system.send('PWA.install', { ...app, installUrlOrBundleUrl: address })
  await system.send('PWA.changeAppUserSettings', {
    ...app,
    displayMode: 'standalone',
  })
  return { browser, tab, system, app }
}

function rows(page: Page) {
  return page.locator('.library .rows > li')
}

test(
  'a .gakufu and a .musicxml file opened from the desktop are each opened in a window of their own, once, and one that is no music, or is gone, says so',
  INSTALLS,
  async (context) => {
    const { browser, tab, system, app } = await install(context)
    const folder = await mkdtemp(join(tmpdir(), 'gakufu-desktop-'))
    context.after(() => rm(folder, { recursive: true }))
    const gakufu = join(folder, 'mine.gakufu')
    await writeFile(
      gakufu,
      scoreToFile({ ...odeToJoy(), id: 'mine', title: 'Mine' }),
    )
    const before = await rows(tab).count()

    const opened: Page[] = []
    browser.on('page', (page) => opened.push(page))
    const both = browser.waitForEvent('page', () => opened.length === 2)
    await system.send('PWA.launchFilesInApp', {
      ...app,
      files: [gakufu, MUSIC_XML],
    })
    await both
    const titles: (string | null)[] = []
    for (const page of opened) {
      await page.locator('.systems svg').first().waitFor()
      titles.push(await page.locator('.bar.top h1').textContent())
    }
    assert.deepEqual(titles.toSorted(), ['Every key', 'Mine'])

    // A page that is loaded again does not open its file again.
    await opened[0]?.reload()
    await opened[0]?.locator('.systems svg').first().waitFor()
    await tab.reload()
    await libraryListed(tab)
    assert.equal(await rows(tab).count(), before + 2)

    await writeFile(join(folder, 'broken.gakufu'), 'no music')
    for (const [file, said] of [
      ['broken.gakufu', 'broken.gakufu could not be opened.'],
      ['gone.gakufu', 'The file could not be opened.'],
    ] as const) {
      const opening = browser.waitForEvent('page')
      await system.send('PWA.launchFilesInApp', {
        ...app,
        files: [join(folder, file)],
      })
      const page = await opening
      await page.getByRole('alert').getByText(said).waitFor()
    }
  },
)

test(
  'the shortcuts on the icon are New score, Import, Tuner, and Metronome, and each opens what it names, once',
  INSTALLS,
  async (context) => {
    const { browser, tab, system, app } = await install(context)
    const shortcuts: { name: string; url: string }[] = await tab.evaluate(
      async () =>
        (await (await fetch('manifest.webmanifest')).json()).shortcuts,
    )
    const shown: Record<string, string> = {}
    for (const { name, url } of shortcuts) {
      const opening = browser.waitForEvent('page')
      await system.send('PWA.launch', {
        ...app,
        url: new URL(url, address).href,
      })
      const page = await opening
      await page
        .locator('.popover:popover-open, .tools-screen')
        .first()
        .waitFor()
      const [popover] = await popoversOpen(page)
      shown[name] = popover
        ? `“${popover.name}” over ${await page.title()}`
        : await page.title()
      if (!popover) continue
      await page.reload()
      await libraryListed(page)
      assert.deepEqual(await popoversOpen(page), [], name)
    }
    assert.deepEqual(shown, {
      'New score': '“New” over Gakufu',
      Import: '“Import” over Gakufu',
      Tuner: 'Tuner · Gakufu',
      Metronome: 'Metronome · Gakufu',
    })
  },
)
