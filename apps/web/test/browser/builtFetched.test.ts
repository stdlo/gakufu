// What the built app fetches and when: sounds, the parts of the app, its
// fonts, and a newer build.

import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { strFromU8, unzipSync } from 'fflate'
import { chromiumOnly, skippedIn } from '@gakufu/test-browser'
import { builtPackages } from './builtApp.ts'
import {
  answer,
  focusedName,
  openOptions,
  openSounds,
  recordingsReady,
} from './editorPage.ts'
import { fingerOn } from './phonePage.ts'
import {
  CHORD_SHEET,
  RECORDER,
  RECORDINGS,
  TONES,
  address,
  asked,
  askedLater,
  browser,
  chooseScoreFile,
  dist,
  firstBuildAfter,
  inOneLine,
  inWorker,
  keptFiles,
  newerBuild,
  openControlled,
  openOnPhone,
  openPartOfRecorder,
  openSlowRecorder,
  openUncontrolled,
  publishNewer,
  pullIs,
  pullIsOver,
  pullSign,
  recordingsPlayed,
  rowAndList,
  scriptsReplaced,
  sending,
  site,
  timePasses,
  timesLookedFor,
  unendingFetch,
  until,
  useEachLaterPart,
} from './builtSite.ts'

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
  site.unending = `${recordings}/${first}`
  const stalled = once(unendingFetch, 'asked', {
    signal: AbortSignal.timeout(30_000),
  })
  await page
    .getByRole('button', { name: 'Baroque recorder, Loads 2.1 MB' })
    .click()
  await stalled
  site.unending = undefined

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

test('what keeps scores at a place is fetched when its panel is first opened, not before, and opens again with no network', async () => {
  asked.length = 0
  const page = await openControlled()
  await page.getByRole('button', { name: 'Options' }).click()
  await page.getByRole('button', { name: 'Turn on syncing' }).waitFor()
  assert.deepEqual(askedLater(), [])

  await page.getByRole('button', { name: 'Turn on syncing' }).click()
  await page.getByLabel('Invite code').waitFor()
  assert.deepEqual(
    askedLater(),
    [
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
    ],
    'What the panel fetches as it opens has changed. All of what keeps ' +
      'scores at a place has to be fetched then, so that it is there with ' +
      'no network: where that still holds, name the files as they are now.',
  )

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
// 162,500 bytes now: more than the limit is to be looked at, and the limit moved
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
    await answer(page, 'Light or dark', chosen)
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
  site.served = dist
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
  site.refused = 'sw.js'
  await look.click()
  await changes.getByText('No answer. Check the network.').waitFor()
  site.refused = undefined

  // A newer one that can't be fetched whole is not taken.
  site.served = await newerBuild()
  site.refused = 'manifest.webmanifest'
  await look.click()
  await changes
    .getByText('The newer one didn’t load. Check the network.')
    .waitFor()
  site.refused = undefined

  // The keyboard goes from the look to the reload.
  await look.press('Enter')
  await changes.getByText('A newer Gakufu is ready.').waitFor()
  assert.equal(await focusedName(page), 'Reload')
  await page.keyboard.press('Enter')
  await page.getByText('Pressing newer00').waitFor()
  site.served = dist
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
  'a finger’s moves on the library can be refused only while the list is at an end, so that a scroll from anywhere else waits for nothing',
  chromiumOnly('only Chromium tells a test which listeners may refuse a touch'),
  async () => {
    const page = await openOnPhone()
    await page.setViewportSize({ width: 390, height: 220 })
    const session = await page.context().newCDPSession(page)
    const { result } = await session.send('Runtime.evaluate', {
      expression: 'document.body',
    })
    const { objectId } = result
    assert.ok(objectId)
    const refusing = async () => {
      const { listeners } = await session.send(
        'DOMDebugger.getEventListeners',
        { objectId },
      )
      const moves = listeners.filter(({ type }) => type === 'touchmove')
      return moves.filter(({ passive }) => !passive).length
    }
    // Resolves once the page has heard of the scroll, a frame after it.
    const scrollTo = (top: number) =>
      page.evaluate((top) => {
        document.body.scrollTo(0, top)
        return new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        })
      }, top)
    assert.equal(await refusing(), 1)
    await scrollTo(40)
    assert.equal(await refusing(), 0)
    await scrollTo(10_000)
    assert.equal(await refusing(), 1)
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
    site.served = await newerBuild()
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

test('Sync now in Options does by a key what pulling the library down does', async (t) => {
  firstBuildAfter(t)
  const page = await openControlled()
  await page.getByRole('button', { name: 'Options' }).click()
  const refresh = page.getByRole('button', { name: 'Sync now' })
  const said = page.locator('.refresh-line').getByRole('status')
  await refresh.press('Enter')
  await said.getByText('Up to date.').waitFor()
  site.served = await newerBuild()
  await refresh.press('Enter')
  await said.getByText('A newer Gakufu is ready.').waitFor()
  assert.equal(
    await refresh.evaluate((button) => button === document.activeElement),
    true,
  )
  await page.context().close()
})

test('a newer build is taken though a recording that was kept can’t be brought up to it', async () => {
  const page = await openControlled()
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
  await openSounds(page)
  // A changed recording has another name, so the browser has no copy of it
  // to give in the server's place: neither may it keep one of these.
  site.isKept = false
  await page.getByRole('button', { name: 'Flute, Loads 1.8 MB' }).click()
  // One recording is no longer kept, as if the newer build had changed it.
  await keptFiles(page, '/later/', 1)
  site.refused = await page.evaluate(async () => {
    const kept = await caches.open('gakufu-kept')
    const [first] = await kept.keys()
    if (!first) throw new Error('No recording is kept')
    await kept.delete(first)
    return new URL(first.url).pathname.replace('/gakufu/', '')
  })
  asked.length = 0
  await publishNewer(page)
  await page.getByText('A newer Gakufu is ready.').waitFor()
  assert.ok(asked.includes(site.refused))
  site.refused = undefined
  site.isKept = true
  site.served = dist
  await page.context().close()
})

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
    site.isKept = false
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

test('a part of the app that the server has no longer, a newer build being there, says to reload', async (t) => {
  firstBuildAfter(t)
  site.isKept = false
  const page = await openUncontrolled()
  site.served = await newerBuild()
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
  site.isKept = false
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
