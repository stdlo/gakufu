// The app installed as Chrome and Edge install it, in windows of its own: what
// its files and the shortcuts on its icon open, and its top line as the title
// bar.

import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { odeToJoy, scoreToFile } from '@gakufu/core'
import { chromiumOnly, launchIn } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { address, libraryListed, newContext } from './app.ts'
import { openSample, popoversOpen } from './editorPage.ts'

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

// Has the page drawn as in a window whose title bar is put away, which nothing
// but a person's press on the window does, with the system's buttons so wide at
// each end of it.
async function putTitleBarAway(page: Page): Promise<void> {
  await page.evaluate(() => {
    const isAway = '(display-mode: window-controls-overlay)'
    const applyIn = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule) {
          const { media } = rule
          media.mediaText = media.mediaText.replace(isAway, '(min-width: 0px)')
        }
        if (rule instanceof CSSGroupingRule || rule instanceof CSSStyleRule) {
          applyIn(rule.cssRules)
        }
      }
    }
    for (const sheet of document.styleSheets) applyIn(sheet.cssRules)
    const { style } = document.documentElement
    style.setProperty('--title-bar-left', '80px')
    style.setProperty('--title-bar-right', '112px')
  })
}

// The top line that is in sight: what the system does with a press on it and on
// what is on it, and whether all of that is whole between the system's buttons.
function topLine(page: Page) {
  return page.evaluate(() => {
    const line = [
      ...document.querySelectorAll('.bar.top, .library > header'),
    ].find((one) => !one.closest('[inert]'))
    if (!line) throw new Error('There is no top line')
    const pressOn = (element: Element) =>
      getComputedStyle(element).getPropertyValue('app-region')
    const pressed = [...line.querySelectorAll('a, button, input')].filter(
      (one) => one.checkVisibility() && one.getBoundingClientRect().width > 1,
    )
    return {
      line: pressOn(line),
      pressed: [...new Set(pressed.map(pressOn))],
      isClear: pressed.every((one) => {
        const { left, right } = one.getBoundingClientRect()
        return left >= 80 && right <= innerWidth - 112
      }),
      isWhole: line.scrollWidth <= line.clientWidth,
    }
  })
}

const AS_TITLE_BAR = {
  line: 'drag',
  pressed: ['no-drag'],
  isClear: true,
  isWhole: true,
}

test(
  'with the title bar put away the top line of the library, a score, and the tools is the title bar, in every look and in the smallest window: it moves the window but where something is pressed, and is clear of the system’s buttons',
  chromiumOnly('Only Chromium puts a title bar away.'),
  async () => {
    for (const [look, ground] of [
      ['label', '#eceae1'],
      ['riso', '#fcf8ee'],
      ['sheer', '#e1dfd5'],
      ['material', '#ffe9e5'],
    ]) {
      const context = await newContext()
      const page = await context.newPage()
      await page.addInitScript(
        (settings) => localStorage.setItem('gakufu.settings', settings),
        JSON.stringify({ look }),
      )
      await page.goto(address)
      await libraryListed(page)
      assert.equal((await topLine(page)).line, 'none', `${look} in a tab`)
      // What the system draws its buttons on, which is the ground of the line.
      assert.equal(
        await page
          .locator('meta[name=theme-color][media]')
          .getAttribute('content'),
        ground,
      )
      await putTitleBarAway(page)
      const assertTitleBar = async (screen: string) => {
        for (const width of [1440, 1040, 528]) {
          await page.setViewportSize({ width, height: 800 })
          await page.evaluate(() => new Promise(requestAnimationFrame))
          await page.evaluate(() => new Promise(requestAnimationFrame))
          assert.deepEqual(
            await topLine(page),
            AS_TITLE_BAR,
            `${look}, ${screen}, ${width}`,
          )
        }
      }
      await assertTitleBar('library')
      await openSample(page, 'Ode to Joy')
      await assertTitleBar('score')
      await page.evaluate(() => {
        location.hash = '#/tools/record'
      })
      await page.locator('.tools-screen').waitFor()
      await assertTitleBar('tools')
      await context.close()
    }
  },
)

test(
  'with the title bar put away the library’s row stands still over the list, which scrolls under it',
  chromiumOnly('Only Chromium puts a title bar away.'),
  async () => {
    const context = await newContext({ viewport: { width: 1000, height: 200 } })
    const page = await context.newPage()
    await page.goto(address)
    await libraryListed(page)
    await putTitleBarAway(page)
    await page.mouse.move(500, 150)
    await page.mouse.wheel(0, 400)
    await page.waitForFunction(
      () => (document.querySelector('.scroll-box')?.scrollTop ?? 0) > 0,
    )
    assert.equal(
      await page
        .locator('.library > header')
        .evaluate((row) => row.getBoundingClientRect().top),
      0,
    )
  },
)
