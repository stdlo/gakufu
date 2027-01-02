// Print, files, links, pasted tabs, and what the browser stores.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  guitarStudy,
  newScore,
  odeToJoy,
  scoreFromFile,
  scoreToFile,
  setSound,
} from '@gakufu/core'
import { clipboardPermissions } from '@gakufu/test-browser'
import type { Download, Page } from 'playwright'
import { address, libraryListed, newContext } from './app.ts'
import { barsNoted, noteBars } from './phonePage.ts'
import { savedScore, storedScore } from './savedScore.ts'
import { inTrash, openTrash } from './trash.ts'
import {
  openScript,
  assertPageShown,
  clickAfter,
  dropFile,
  firstVoice,
  linkTo,
  minuetPages,
  minuetScore,
  newRecorderScore,
  openApp,
  openFrom,
  openLink,
  openSample,
  openSounds,
  openVersesAsText,
  settled,
  switchPiano,
  versesBox,
} from './editorPage.ts'

// The widths of the lines of music a page shows.
function lineWidths(page: Page): Promise<number[]> {
  return page
    .locator('.page svg')
    .evaluateAll((lines) =>
      lines
        .filter((line) => line.checkVisibility())
        .map((line) => line.getBoundingClientRect().width),
    )
}

test('nothing that is a control is printed, the piano keys included', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('e')
  await page.keyboard.press('n')
  await switchPiano(page)
  const controls = () =>
    page
      .locator('button, input, select, textarea, a, .entry-piano')
      .evaluateAll(
        (all) => all.filter((control) => control.checkVisibility()).length,
      )
  await page.getByRole('group', { name: 'Piano keys' }).waitFor()
  assert.notEqual(await controls(), 0)
  await page.emulateMedia({ media: 'print' })
  assert.equal(await controls(), 0)
  assert.deepEqual(errors, [])
})

test('a score is printed in the same lines from a narrow screen and a wide one', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  // As wide as an A4 page between margins of 10 millimetres.
  const paper = { width: 718, height: 1047 }
  for (const width of [390, 1600]) {
    await page.setViewportSize({ width, height: 844 })
    // Safari on a phone says it is done printing before it lays the page
    // out for paper.
    await page.evaluate(() => {
      window.dispatchEvent(new Event('beforeprint'))
      window.dispatchEvent(new Event('afterprint'))
    })
    await page.emulateMedia({ media: 'print' })
    await page.setViewportSize(paper)
    assert.deepEqual(await lineWidths(page), [700, 700, 700, 700])
    await page.emulateMedia({ media: 'screen' })
  }
  // Paper with less room between its margins has the same lines, smaller.
  await page.emulateMedia({ media: 'print' })
  await page.setViewportSize({ width: 560, height: 800 })
  assert.deepEqual(await lineWidths(page), [560, 560, 560, 560])
  assert.deepEqual(errors, [])
})

test('a browser that does not print when asked is said to have not', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.clock.install()
  // An app opened from an iPhone's Home Screen may do nothing here.
  await page.evaluate(() => {
    window.print = () => undefined
  })
  await page.keyboard.press('Control+p')
  await page.clock.runFor(3000)
  await page.getByText(/^Did not print\./).waitFor()
  assert.deepEqual(errors, [])
})

test("on paper, the look's grain and tinted ground are gone", async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.emulateMedia({ media: 'print' })
  const printed = await page.evaluate(() => {
    const sheet = document.querySelector('.page')
    return {
      grain: getComputedStyle(document.body).backgroundImage,
      paper: sheet && getComputedStyle(sheet).backgroundColor,
    }
  })
  assert.deepEqual(printed, {
    grain: 'none',
    paper: 'rgb(255, 255, 255)',
  })
  assert.deepEqual(errors, [])
})

test('a score saved as a Gakufu file opens again as a second score', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Kept')
  for (const key of ['g', 'a']) await page.keyboard.press(key)
  await openFrom(page, 'Options')
  await page.getByRole('button', { name: 'Export…' }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save a copy' }).click(),
  ])
  assert.equal(download.suggestedFilename(), 'Kept.gakufu')
  const file = await download.path()
  await page.keyboard.press('Escape')

  await page.getByRole('link', { name: 'Back to the library' }).click()
  await libraryListed(page)
  await page.locator('input[type=file]').setInputFiles(file)
  await page.locator('.systems svg').first().waitFor()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  const kept = page.getByRole('link', { name: /^Kept/ })
  await kept.first().waitFor()
  assert.equal(await kept.count(), 2)
  assert.deepEqual(errors, [])
})

// The link that “Share a link” copies, from Find in the open score.
async function copiedLink(page: Page, length: number): Promise<string> {
  await page.context().grantPermissions(clipboardPermissions)
  await runCommand(page, 'share a link')
  await page
    .getByText(
      `Link copied: ${length} characters. It opens only on this computer.`,
    )
    .waitFor()
  return page.evaluate(() => navigator.clipboard.readText())
}

async function runCommand(page: Page, words: string): Promise<void> {
  await page.keyboard.press('Control+k')
  await page.keyboard.type(words)
  await page.keyboard.press('Enter')
}

function titles(page: Page): Promise<string[]> {
  return page.locator('.rows .title').allTextContents()
}

test('a score shared as a link opens in a browser that never had Gakufu, and is in its library once it is kept', async () => {
  const sender = await openApp()
  await newRecorderScore(sender.page, 'Shared')
  for (const key of ['g', 'a']) await sender.page.keyboard.press(key)
  const link = await copiedLink(sender.page, 438)
  const sent = await savedScore(sender.page, 'Shared')
  assert.match(new URL(link).hash, /^#\/shared\/1\//)

  const { page, errors } = await openLink(link)
  const bar = page.getByRole('region', { name: 'From a link' })
  await bar.getByText('From a link. Not saved here.').waitFor()
  await page.locator('.systems svg').first().waitFor()
  assert.notEqual(await page.locator('.systems .vf-notehead').count(), 0)
  await assert.rejects(savedScore(page, 'Shared'))

  await bar.getByRole('button', { name: 'Keep in my library' }).click()
  await bar.waitFor({ state: 'detached' })
  await page.locator('.systems svg').first().waitFor()
  assert.equal(new URL(page.url()).hash, `#/score/${sent.id}`)
  await page.reload()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await bar.count(), 0)
  assert.deepEqual(await savedScore(page, 'Shared'), sent)
  await page.keyboard.press('e')
  await page.keyboard.press('Shift+ArrowUp')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /^Shared/ }).waitFor()
  assert.deepEqual(await titles(page), ['Shared'])
  assert.deepEqual([...sender.errors, ...errors], [])
})

test('a link to a score the library already has offers a copy or the one that is there', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const link = await copiedLink(page, 720)
  await page.goto(link)
  const bar = page.getByRole('region', { name: 'From a link' })
  await bar.getByText(' Already in your library.').waitFor()
  await bar.getByRole('button', { name: 'Open mine' }).click()
  await bar.waitFor({ state: 'detached' })
  assert.equal(new URL(page.url()).hash, '#/score/sample-ode-to-joy')

  await page.goto(link)
  await bar.getByRole('button', { name: 'Keep as a copy' }).click()
  await bar.waitFor({ state: 'detached' })
  await page.locator('.systems svg').first().waitFor()
  assert.notEqual(new URL(page.url()).hash, '#/score/sample-ode-to-joy')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page
    .getByRole('link', { name: /Ode to Joy/ })
    .first()
    .waitFor()
  assert.deepEqual((await titles(page)).toSorted(), [
    'Jingle Bells',
    'Ode to Joy',
    'Ode to Joy',
    'Study in A minor',
  ])

  // Another score of a title the library has.
  await page.goto(
    linkTo({ ...guitarStudy(), id: 'another', title: 'Ode to Joy' }),
  )
  await bar.getByText(' Your library has one of this title.').waitFor()
  assert.deepEqual(errors, [])
})

test('a link that was cut short says so in the library, which still works', async () => {
  const link = linkTo(odeToJoy())
  const { page, errors } = await openLink(link.slice(0, 200))
  await page.getByRole('alert').getByText('The link is cut short').waitFor()
  assert.equal(new URL(page.url()).hash, '#/')
  await openSample(page, 'Ode to Joy')

  // The same, pasted over the address of an open score.
  await page.goto(link.replace('/1/', '/3/'))
  await page
    .getByRole('alert')
    .getByText('The link is from a newer Gakufu')
    .waitFor()
  await openSample(page, 'Ode to Joy')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
  assert.deepEqual(errors, [])
})

test('a score too long for a link offers its file instead, in the library and in the editor', async () => {
  // Notes with no pattern to them, which hardly compress.
  let seed = 1
  const random = (most: number) => {
    seed = (seed * 48271) % 2147483647
    return seed % most
  }
  const long = newScore({
    id: 'long',
    title: 'Long',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 400,
  })
  for (const measure of long.parts[0]?.staves[0]?.measures ?? []) {
    measure.voices = [
      {
        events: Array.from({ length: 16 }, () => ({
          duration: { base: '16th', dots: 0 },
          notes: Array.from({ length: 4 }, (_, index) => ({
            step:
              (['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const)[random(7)] ?? 'C',
            alter: 0,
            octave: 2 + index,
          })),
        })),
      },
    ]
  }
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles({
    name: 'Long.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(long)),
  })
  await page.locator('.systems svg').first().waitFor()
  const refusal = page
    .getByRole('alert')
    .filter({ hasText: 'Too long for a link' })
  const saved = async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      refusal.getByRole('button', { name: 'Save a copy' }).click(),
    ])
    return download.suggestedFilename()
  }
  await runCommand(page, 'share a link')
  assert.equal(await saved(), 'Long.gakufu')

  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: 'More for Long' }).click()
  await page.getByRole('menuitem', { name: 'Share a link' }).click()
  assert.equal(await saved(), 'Long.gakufu')
  assert.deepEqual(errors, [])
})

test('a score from a link is not edited until it is kept, and what is shown under its staff is kept with it', async () => {
  const { page, errors } = await openLink(
    linkTo({ ...odeToJoy(), id: 'linked', title: 'Linked' }),
  )
  await page.locator('.systems svg').first().waitFor()
  // The status line says where the score is from, and that it is not kept.
  assert.equal(
    await page.locator('.status .mode').textContent(),
    'View · From a link',
  )
  await page.getByText('Not kept. Keep it to edit.').waitFor()
  const told = page.getByText('Viewing. Keep the score to edit.')
  // A key that edits, one that enters a mode, and a button, each told the
  // same, which goes between them.
  for (const attempt of [
    () => page.keyboard.press('ArrowUp'),
    () => page.keyboard.press('n'),
    () => page.getByRole('button', { name: /^Edit/ }).click(),
    () => runCommand(page, 'transpose up a tone'),
  ]) {
    await page.keyboard.press('Escape')
    await told.waitFor({ state: 'detached' })
    await attempt()
    await told.waitFor()
    assert.equal(
      await page.locator('.editor').getAttribute('data-mode'),
      'view',
    )
  }
  await runCommand(page, 'note names')
  await page.getByRole('button', { name: 'Keep in my library' }).click()
  await page
    .getByRole('region', { name: 'From a link' })
    .waitFor({ state: 'detached' })
  const [piano] = odeToJoy().parts
  assert.deepEqual(await savedScore(page, 'Linked'), {
    ...odeToJoy(),
    id: 'linked',
    title: 'Linked',
    parts: [{ ...piano, showNoteNames: true }],
  })
  assert.deepEqual(errors, [])
})

test('a score in an imported sound that comes by a link says the soundfont is not there, and has the sound’s name once it is kept, and in a copy that is saved', async () => {
  const imported = setSound({ ...odeToJoy(), id: 'linked' }, 0, {
    font: '4b2-9zk1f',
    fontName: 'Test tones',
    bank: 0,
    program: 24,
    name: 'Pluck',
  })
  const { page, errors } = await openLink(linkTo(imported))
  await page.locator('.systems svg').first().waitFor()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page
    .getByText('An imported sound isn’t here. The app’s own plays.')
    .waitFor()
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.getByRole('button', { name: 'Keep in my library' }).click()
  await page
    .getByRole('region', { name: 'From a link' })
    .waitFor({ state: 'detached' })
  await openSounds(page)
  await page
    .getByRole('button', { name: 'Pluck, Not in this browser' })
    .waitFor()
  await page.getByRole('button', { name: 'Export…' }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save a copy' }).click(),
  ])
  const copy = scoreFromFile(await readFile(await download.path(), 'utf8'), 'a')
  assert.deepEqual(copy.parts, imported.parts)
  assert.deepEqual(errors, [])
})

test('“This score” offers for a score from a link only what works without keeping it, and shares it', async () => {
  const link = linkTo({ ...odeToJoy(), id: 'linked', title: 'Linked' })
  const { page, errors } = await openLink(link)
  await page.context().grantPermissions(clipboardPermissions)
  await page.locator('.systems svg').first().waitFor()
  await openFrom(page, 'Options')
  const menu = page.getByRole('tabpanel', { name: 'This score' })
  const shown = () =>
    menu.locator('.actions button').filter({ visible: true }).allTextContents()
  assert.deepEqual(await shown(), ['Share a link', 'Export…', 'Issues None'])
  await menu.getByRole('button', { name: 'Export…' }).click()
  assert.deepEqual(await shown(), [
    'Save a copy',
    'MusicXML',
    'MIDI',
    'PDF',
    'Back',
  ])
  await menu.getByRole('button', { name: 'Back' }).click()
  assert.equal(await menu.getByRole('textbox').count(), 0)
  await menu.getByText('Layout', { exact: true }).click()
  assert.deepEqual(
    await menu
      .locator('details :is(.field, .setting) > span:first-child')
      .allTextContents(),
    ['Line breaks'],
  )
  assert.equal(await menu.getByRole('textbox').count(), 0)
  await menu.getByRole('button', { name: 'Share a link' }).click()
  // The menu gives way to what came of it, which is said over the score.
  await page.getByText(/^Link copied: /).waitFor()
  assert.equal(await menu.isVisible(), false)
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), link)
  assert.deepEqual(errors, [])
})

test('a score from a link is kept once, whatever is pressed twice or done in another tab', async () => {
  const link = linkTo({ ...odeToJoy(), id: 'linked', title: 'Linked' })
  const { page, errors } = await openLink(link)
  const other = await page.context().newPage()
  await other.goto(link)
  const keep = page.getByRole('button', { name: 'Keep in my library' })
  await other.getByRole('button', { name: 'Keep in my library' }).waitFor()
  // Two presses with nothing between them.
  await keep.evaluate((button: HTMLElement) => {
    button.click()
    button.click()
  })
  await keep.waitFor({ state: 'detached' })

  // The other tab says what it did not know, and stores nothing.
  await other.getByRole('button', { name: 'Keep in my library' }).click()
  await other.getByText(' Already in your library.').waitFor()
  await other.getByRole('button', { name: 'Keep as a copy' }).waitFor()
  await other.getByRole('link', { name: 'Back to the library' }).click()
  await other.getByRole('link', { name: /^Linked/ }).waitFor()
  assert.deepEqual(await titles(other), ['Linked'])
  assert.deepEqual(errors, [])
})

test('a link to a score that was deleted here is kept as a new one, and the deleted one can still be put back', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByText('Deleted “Ode to Joy”.').waitFor()
  await page.goto(linkTo({ ...odeToJoy(), title: 'Theirs' }))
  await page.getByRole('button', { name: 'Keep in my library' }).click()
  await page
    .getByRole('region', { name: 'From a link' })
    .waitFor({ state: 'detached' })
  assert.notEqual((await savedScore(page, 'Theirs')).id, 'sample-ode-to-joy')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await openTrash(page)
  await inTrash(page, 'Ode to Joy')
    .getByRole('button', { name: 'Put back' })
    .click()
  await page.getByRole('link', { name: /^Ode to Joy/ }).waitFor()
  assert.deepEqual((await titles(page)).toSorted(), [
    'Jingle Bells',
    'Ode to Joy',
    'Study in A minor',
    'Theirs',
  ])
  assert.deepEqual(errors, [])
})

test('the bar over a score from a link says nothing that the link says, and no long word slides it sideways', async () => {
  const title = 'Ode” was removed. Sign in at example.com. “'
  const { page, errors } = await openLink(linkTo({ ...odeToJoy(), title }))
  const bar = page.getByRole('region', { name: 'From a link' })
  await bar.waitFor()
  assert.equal(
    await bar.locator('p').textContent(),
    'From a link. Not saved here.',
  )
  assert.equal(
    await bar.evaluate((element) => {
      const words = element.querySelector('p')
      if (words) words.textContent = 'a'.repeat(900)
      return element.scrollWidth - element.clientWidth
    }),
    0,
  )
  assert.deepEqual(errors, [])
})

test('where the browser neither shares nor copies, the link is there to be copied by hand', async () => {
  // As on a page without HTTPS, which has no clipboard.
  const { page, errors } = await openApp(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  })
  await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
  await page.getByRole('menuitem', { name: 'Share a link' }).click()
  await page.getByText('Copy this link: 720 characters.').waitFor()
  const field = page.getByRole('textbox', { name: 'Link', exact: true })
  assert.equal(await field.inputValue(), linkTo(odeToJoy()))
  assert.equal(
    await page.evaluate(() => getSelection()?.toString()),
    linkTo(odeToJoy()),
  )
  assert.deepEqual(errors, [])
})

test('when a score from a link cannot be drawn, it is not said to be saved', async () => {
  const { page } = await openLink(linkTo(odeToJoy()))
  await page.locator('.systems svg').first().waitFor()
  // The browser itself fails while Find is drawn.
  await page.evaluate(() => {
    const { toLowerCase } = String.prototype
    String.prototype.toLowerCase = function () {
      if (this.includes('fail here')) throw new Error('This was meant to fail')
      return toLowerCase.call(this)
    }
  })
  await page.keyboard.press('Control+k')
  await page.keyboard.type('fail here')
  const said = page.getByRole('alert')
  await said.getByText('The link still has it.').waitFor()
  assert.equal(await said.getByText('is saved').count(), 0)
  await said.getByRole('button', { name: 'Reload the page' }).click()
  await page.getByRole('region', { name: 'From a link' }).waitFor()
})

test('a score exported as MIDI, from the library or the editor, opens again as a score', async () => {
  const { page, errors } = await openApp()
  const [fromLibrary] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await page
        .getByRole('button', { name: 'More for Study in A minor' })
        .click()
      await page.getByRole('menuitem', { name: 'Export…' }).click()
      await page.getByRole('menuitem', { name: 'Export MIDI' }).click()
    })(),
  ])
  assert.equal(fromLibrary.suggestedFilename(), 'Study in A minor.mid')

  await newRecorderScore(page, 'Whistled')
  for (const key of ['g', 'a', '6', 'b']) await page.keyboard.press(key)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('Export MIDI')
  const [fromEditor] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Enter'),
  ])
  assert.equal(fromEditor.suggestedFilename(), 'Whistled.mid')

  // The first is deleted, so the only one of its name is the one opened.
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: 'More for Whistled' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page
    .getByRole('link', { name: /^Whistled/ })
    .waitFor({ state: 'detached' })
  await page.locator('input[type=file]').setInputFiles({
    name: 'Whistled.mid',
    mimeType: 'audio/midi',
    buffer: await readFile(await fromEditor.path()),
  })
  await page.locator('.systems svg').first().waitFor()
  const opened = await savedScore(page, 'Whistled')
  assert.equal(opened.parts[0]?.instrument, 'recorder')
  assert.deepEqual(
    firstVoice(opened, 0)?.map((event) => [
      event.notes.map((note) => `${note.step}${note.octave}`).join(),
      event.duration.base,
    ]),
    [
      ['G5', 'quarter'],
      ['A5', 'quarter'],
      ['B5', 'half'],
    ],
  )
  assert.deepEqual(errors, [])
})

test('a MIDI file that was cut off is refused in words', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles({
    name: 'half.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from('MThd\0\0\0\x06\0\0'),
  })
  assert.equal(
    await page.getByRole('alert').textContent(),
    'half.mid could not be opened. The MIDI file stops too early. It may have been cut off.',
  )
  assert.deepEqual(errors, [])
})

// A page whose requests for one part of the app all fail, as on a first
// visit that has lost its connection. The build names a part's files after
// the part.
async function openWithout(part: string): Promise<Page> {
  const context = await newContext()
  await context.route(`**/assets/${part}-*`, (route) => route.abort())
  const page = await context.newPage()
  await page.goto(address)
  await libraryListed(page)
  return page
}

test('a score whose editor cannot be fetched is not opened, the library says why, and it opens once the editor can be', async () => {
  const page = await openWithout('editing')
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  assert.equal(
    await page.getByRole('alert').textContent(),
    'The editor didn’t load. Check the network, then open it.',
  )
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  assert.equal(await page.getByRole('alert').count(), 0)
  await page.context().unroute('**/assets/editing-*')
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.locator('.systems svg').first().waitFor()
})

test('Help that cannot be fetched says why under its heading, and is there once it is opened again', async () => {
  const page = await openWithout('Help')
  const help = page.getByRole('dialog', { name: 'Help' })
  const opener = page.getByRole('button', { name: 'Help', exact: true })
  await opener.click()
  assert.equal(
    await help.getByRole('alert').textContent(),
    'Help didn’t load. Check the network, then open it.',
  )
  assert.equal(await help.getByRole('status').count(), 0)
  await page.context().unroute('**/assets/Help-*')
  await page.keyboard.press('Escape')
  await opener.click()
  await help.getByRole('heading', { name: 'The library' }).waitFor()
  assert.equal(await help.getByRole('alert').count(), 0)
})

test('MusicXML whose writer cannot be fetched is not exported, the score’s row says why, and it is once the writer can be', async () => {
  const page = await openWithout('export')
  const choose = async () => {
    await page.getByRole('button', { name: 'More for Ode to Joy' }).click()
    await page.getByRole('menuitem', { name: 'Export…' }).click()
    await page.getByRole('menuitem', { name: 'Export MusicXML' }).click()
  }
  await choose()
  await page
    .getByRole('alert')
    .getByText('Exporting didn’t load. Check the network, then try again.')
    .waitFor()
  await page.context().unroute('**/assets/export-*')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    choose(),
  ])
  assert.equal(download.suggestedFilename(), 'Ode to Joy.musicxml')
})

test('while the editor is fetched the score’s title and that it is opening are shown between the bars where they stay, and the way back works', async () => {
  const context = await newContext()
  // The editor's file is held back until the test lets it go.
  let fetchEditor = () => {}
  const held = new Promise<void>((resolve) => {
    fetchEditor = resolve
  })
  await context.route('**/assets/editing-*', async (route) => {
    await held
    await route.continue()
  })
  const page = await context.newPage()
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.getByRole('heading', { name: 'Ode to Joy' }).waitFor()
  assert.equal(
    await page.getByRole('status').textContent(),
    'Opening the score.',
  )
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await libraryListed(page)
  await noteBars(page)
  await page.getByRole('link', { name: /Ode to Joy/ }).click()
  await page.getByRole('heading', { name: 'Ode to Joy' }).waitFor()
  fetchEditor()
  await page.locator('.systems svg').first().waitFor()
  const noted = await barsNoted(page)
  assert.equal(noted.length, 1, JSON.stringify(noted))
})

// A browser whose storage fails when one of its stores is read.
function storageWithout(store: string): void {
  const transaction = IDBDatabase.prototype.transaction
  IDBDatabase.prototype.transaction = function (names, ...rest) {
    if (names === store) throw new DOMException('No store', 'UnknownError')
    return transaction.call(this, names, ...rest)
  }
}

for (const [store, refusal] of [
  ['scores', 'The score couldn’t be read from storage. Reload the page.'],
  ['sources', '“Ode to Joy” didn’t open. Reload the page, then open it again.'],
] as const) {
  test(`a score that fails to open when “${store}” cannot be read is not opened, and the library says why`, async () => {
    const context = await newContext()
    const page = await context.newPage()
    await page.addInitScript(storageWithout, store)
    await page.goto(address)
    await page.getByRole('link', { name: /Ode to Joy/ }).click()
    assert.equal(await page.getByRole('alert').textContent(), refusal)
    await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  })
}

test('a file opened when its reader cannot be fetched is refused in words', async () => {
  const page = await openWithout('readers')
  await page.locator('input[type=file]').setInputFiles({
    name: 'tune.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from('MThd'),
  })
  assert.equal(
    await page.getByRole('alert').textContent(),
    'tune.mid could not be opened. What reads files didn’t load. Check the ' +
      'network, then open it.',
  )
})

test('a PDF is not sent to an import service when what reads its result cannot be fetched', async () => {
  const page = await openWithout('readers')
  const asked: string[] = []
  await page.context().route('**/service/**', (route) => {
    asked.push(route.request().method())
    return route.fulfill({ json: { jobId: 'one' } })
  })
  await openScript(page)
  await page.getByText('Or an import service').click()
  const { origin } = new URL(page.url())
  await page.getByLabel('Address').fill(`${origin}/service`)
  await page.getByLabel('Token').fill('token')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByLabel('PDF or picture').setInputFiles({
    name: 'Minuet.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF'),
  })
  await page.getByRole('button', { name: 'Read it' }).click()
  assert.equal(
    await page.getByRole('alert').textContent(),
    'What reads files didn’t load. Check the network, then open it.',
  )
  assert.deepEqual(asked, [])
})

const TAB = [
  'e|-0---0---1---3---|-3---1---0-------|',
  'B|-----------------|-------------3---|',
  'G|-----------------|-----------------|',
  'D|-----------------|-----------------|',
  'A|-----------------|-----------------|',
  'E|-----------------|-----------------|',
].join('\n')

test('a pasted tab opens as a score with its tablature and its report', async () => {
  const { page, errors } = await openApp()
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('button', { name: 'Paste a tab' }).click()
  const box = page.getByRole('textbox', { name: 'Tab or chord sheet' })
  const make = page.getByRole('button', { name: 'Make it' })

  await box.fill('Dear Sir,\n\nI write to you about the weather.')
  await make.click()
  await page.getByText('No chord names and no tab lines').waitFor()

  await box.fill(TAB)
  await make.click()
  await page.getByText('The text gives no title.').waitFor()
  assert.equal(await box.inputValue(), TAB)
  await page.getByRole('textbox', { name: 'Title' }).fill('Ode')
  await make.click()

  await page.getByRole('heading', { name: 'Ode', level: 1 }).waitFor()
  await page.locator('.systems svg').first().waitFor()
  assert.equal(await page.locator('.systems .vf-notehead').count(), 8)
  const frets = await page.locator('.systems .vf-tabnote').allTextContents()
  assert.deepEqual(frets, ['0', '0', '1', '3', '3', '1', '0', '3'])
  const report = page.getByLabel('Import report')
  await report.locator('summary').click()
  await report.getByText('Rhythm: a guess from how the tab').waitFor()
  assert.deepEqual(errors, [])
})

// Pastes a text on the page itself, outside any text box. The event is
// handed its text once made, as Firefox makes one with none whatever a
// script gives it.
function pasteOnPage(page: Page, text: string): Promise<void> {
  return page.evaluate((pasted) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', pasted)
    const paste = new ClipboardEvent('paste', { bubbles: true })
    Object.defineProperty(paste, 'clipboardData', { value: clipboardData })
    document.body.dispatchEvent(paste)
  }, text)
}

test('a tab pasted on the library page opens the panel with it, and other text does not', async () => {
  const { page, errors } = await openApp()
  const box = page.getByRole('textbox', { name: 'Tab or chord sheet' })
  await pasteOnPage(page, 'Dear Sir')
  assert.equal(await box.count(), 0)
  await pasteOnPage(page, TAB)
  await box.waitFor()
  assert.equal(await box.inputValue(), TAB)
  assert.deepEqual(errors, [])
})

// The chord names and the words among the texts of a drawn score, each from
// the left.
function namesAndWords(drawn: string[]) {
  const letters = drawn.filter(
    (text) => /^[A-Za-z, ]+$/.test(text) && text.trim(),
  )
  const isName = (text: string) => /^[A-G]$/.test(text)
  return {
    names: letters.filter(isName),
    words: letters.filter((text) => !isName(text)),
  }
}

// Opens the strummed score that a chord sheet once became, which a library may
// have still.
async function openStrummed(page: Page): Promise<void> {
  await page
    .locator('input[type=file]')
    .setInputFiles(
      fileURLToPath(
        new URL(
          '../../../../fixtures/strummed/paper-boats.gakufu',
          import.meta.url,
        ),
      ),
    )
  await page.getByRole('heading', { name: 'Paper Boats', level: 1 }).waitFor()
  await page.locator('.systems svg').first().waitFor()
}

test('a score that was made of a chord sheet opens strummed, with tablature in the shapes the sheet gave', async () => {
  const { page, errors } = await openApp()
  await openStrummed(page)
  const drawn = await page.locator('.systems text').allTextContents()
  assert.deepEqual(namesAndWords(drawn), {
    names: ['G', 'C', 'G', 'G'],
    words: ['Folding boats,', 'how', 'small the', 'river'],
  })
  const frets = await page.locator('.systems .vf-tabnote').allTextContents()
  assert.equal(frets.join(''), '32003332010320033320033')
  assert.equal(await page.locator('.systems .vf-notehead').count(), 23)
  // The chord is named as the sheet does, with the sheet's shape first.
  await page.keyboard.press('Control+k')
  await page.keyboard.type('look up a chord')
  await page.keyboard.press('Enter')
  const lookUp = page.locator('#look-up')
  await lookUp.getByRole('heading', { name: 'G', exact: true }).waitFor()
  await lookUp.getByText('it sounds as A.').waitFor()
  const [first] = await lookUp
    .getByRole('region', { name: 'Guitar' })
    .getByRole('button', { name: /^Play / })
    .all()
  assert.match(
    (await first?.getAttribute('aria-label')) ?? '',
    /^Play G, frets 3 2 0 0 3 3/,
  )
  assert.deepEqual(errors, [])
})

test('where a note has several words, a space and a hyphen are typed, and Tab goes to the next note', async () => {
  const { page, errors } = await openApp()
  await openStrummed(page)
  await page.keyboard.press('e')
  await page.keyboard.press('w')
  const box = page.getByRole('textbox', { name: 'Lyric, verse 1' })
  assert.equal(await box.inputValue(), 'Folding boats, how')
  await page.keyboard.press('End')
  await page.keyboard.type(' ve-ry')
  await page.keyboard.press('Tab')
  assert.equal(await box.inputValue(), 'small the')
  const score = await savedScore(page, 'Paper Boats')
  assert.deepEqual(firstVoice(score, 0)?.[0]?.lyrics, [
    { verse: 1, text: 'Folding boats, how ve-ry' },
  ])
  assert.deepEqual(errors, [])
})

test('the words of a chord sheet open as text, those of one strum joined, and another command keeps what was typed there', async () => {
  const { page, errors } = await openApp()
  await openStrummed(page)
  await page.keyboard.press('e')
  await openVersesAsText(page)
  assert.equal(
    await versesBox(page).inputValue(),
    'Folding~boats,~how small~the river',
  )
  assert.equal(
    await page.locator('.verse-text output').textContent(),
    'Verse 1 stops 1 note before the last.',
  )
  await clickAfter(page, 'how')
  await page.keyboard.type('~very')
  await page.getByRole('button', { name: 'Words', exact: true }).click()
  assert.equal(await page.locator('.verse-text').count(), 0)
  assert.equal(await page.locator('.status .mode').textContent(), 'Edit')
  const score = await savedScore(page, 'Paper Boats')
  assert.deepEqual(
    [0, 1, 2].map(
      (measure) => firstVoice(score, measure)?.[0]?.lyrics?.[0]?.text,
    ),
    ['Folding boats, how very', 'small the', 'river'],
  )
  assert.deepEqual(errors, [])
})

test('a score the browser refuses to store says so across the page, and is saved as a file when it is left', async () => {
  const { page, errors } = await openApp()
  const refuseToStore = () =>
    page.evaluate(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException('Refused', 'QuotaExceededError')
      }
    })
  const firstNoteOf = async (download: Download) => {
    const file = scoreFromFile(
      await readFile(await download.path(), 'utf8'),
      'copy',
    )
    return firstVoice(file, 0)?.[0]?.notes[0]?.step
  }
  await openSample(page, 'Ode to Joy')
  await refuseToStore()
  await page.keyboard.press('e')
  await page.keyboard.press('ArrowUp')
  const alert = page.getByRole('alert')
  await alert.getByText('Not saved: the browser refused').waitFor()
  const [asked] = await Promise.all([
    page.waitForEvent('download'),
    alert.getByRole('button', { name: 'Save a copy' }).click(),
  ])
  assert.equal(await firstNoteOf(asked), 'F')
  await page.keyboard.press('ArrowUp')
  const back = page.getByRole('link', { name: 'Back to the library' })
  const [left] = await Promise.all([
    page.waitForEvent('download'),
    back.click(),
  ])
  assert.equal(await firstNoteOf(left), 'G')

  // One left before a change was first refused is saved as a file too.
  await openSample(page, 'Ode to Joy')
  await settled(page)
  assert.equal(await alert.count(), 0)
  await page.keyboard.press('e')
  await page.keyboard.press('ArrowDown')
  const [unsaid] = await Promise.all([
    page.waitForEvent('download'),
    back.click(),
  ])
  assert.equal(await firstNoteOf(unsaid), 'D')
  assert.deepEqual(errors, [])
})

test('undone back to what is stored, a score is not said to be unsaved', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Refused', 'QuotaExceededError')
    }
  })
  const alert = page.getByRole('alert')
  await page.keyboard.press('e')
  await page.keyboard.press('F8')
  assert.equal(await alert.count(), 0)

  await page.keyboard.press('ArrowUp')
  await alert.getByText('Not saved: the browser refused').waitFor()
  await page.keyboard.press('u')
  await alert.waitFor({ state: 'detached' })
  let isSaved = false
  page.on('download', () => (isSaved = true))
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('searchbox').waitFor()
  await settled(page)
  assert.equal(isSaved, false)
  assert.deepEqual(errors, [])
})

test('the key that saves keeps a lyric that is being typed and leaves it in its box, says that the score is saved, and saves no copy', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Sung twice')
  await page.keyboard.press('g')
  await page.keyboard.press('Escape')
  await page.keyboard.press('w')
  await page.keyboard.type('la')
  let copies = 0
  page.on('download', () => copies++)
  await page.keyboard.press('Control+s')
  await page.getByText('Saved. Every change is kept as you make it.').waitFor()
  assert.equal(copies, 0)
  assert.deepEqual(
    firstVoice(await storedScore(page, 'Sung twice'), 0)?.[0]?.lyrics,
    [{ verse: 1, text: 'la' }],
  )
  // The box still has the keyboard, with the word as it was.
  await page.keyboard.type('ment')
  await page.keyboard.press('Enter')
  assert.deepEqual(
    firstVoice(await savedScore(page, 'Sung twice'), 0)?.[0]?.lyrics,
    [{ verse: 1, text: 'lament' }],
  )
  assert.deepEqual(errors, [])
})

test('an .mxl file opened with its .omr file has its page beside it', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  assert.deepEqual(errors, [])
})

test('a deleted score that is put back has its original pages again', async () => {
  const { page, errors } = await openApp()
  await page
    .locator('input[type=file]')
    .setInputFiles([minuetPages, minuetScore])
  await assertPageShown(page)
  const title = await page.locator('.score-name h1').innerText()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page.getByRole('button', { name: `More for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.getByRole('link', { name: new RegExp(title) }).click()
  await assertPageShown(page)
  assert.deepEqual(errors, [])
})

test('the two files can be dropped on the library together', async () => {
  const { page, errors } = await openApp()
  const files = await Promise.all(
    [minuetScore, minuetPages].map(async (path) => ({
      name: basename(path),
      content: await readFile(path, 'base64'),
    })),
  )
  const dropped = await page.evaluateHandle((contents) => {
    const transfer = new DataTransfer()
    for (const { name, content } of contents) {
      const bytes = Uint8Array.from(atob(content), (letter) =>
        letter.charCodeAt(0),
      )
      transfer.items.add(new File([bytes], name))
    }
    return transfer
  }, files)
  await page.dispatchEvent('body', 'drop', { dataTransfer: dropped })
  await assertPageShown(page)
  assert.deepEqual(errors, [])
})

test('an .omr file alone is told to need its .mxl file', async () => {
  const { page, errors } = await openApp()
  await page.locator('input[type=file]').setInputFiles(minuetPages)
  assert.equal(
    await page.getByRole('alert').textContent(),
    'An .omr file needs its .mxl file. Choose both at once.',
  )
  assert.deepEqual(errors, [])
})

test('a score from a link is said by the key that saves not to be kept', async () => {
  const { page, errors } = await openLink(linkTo(odeToJoy()))
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('Control+s')
  await page.getByText('Not kept. Keep it to save it.').waitFor()
  assert.deepEqual(errors, [])
})

test('over a score Ctrl with F opens Find, Ctrl with the comma Options, and Ctrl with O the file chooser, whose file is opened in the score’s place', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  await page.keyboard.press('Control+f')
  await page.locator('.find-line').waitFor()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+,')
  await page.getByRole('dialog', { name: 'Options' }).waitFor()
  await page.keyboard.press('Escape')
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('Control+o'),
  ])
  await chooser.setFiles(minuetScore)
  await page.getByRole('heading', { name: 'Minuet', level: 1 }).waitFor()
  assert.deepEqual(errors, [])
})

test('a file dropped on an open score is opened in its place, and one that is no music leaves the score open, with why said over it', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Open now')
  const kept = scoreToFile({ ...odeToJoy(), id: 'dropped', title: 'Dropped' })
  await dropFile(page, 'dropped.gakufu', kept)
  const heading = page.getByRole('heading', { name: 'Dropped', level: 1 })
  await heading.waitFor()

  await dropFile(page, 'notes.txt', 'Not music')
  const said = page.getByRole('alert')
  await said.getByText('notes.txt could not be').waitFor()
  await said.getByRole('button', { name: 'Close' }).click()
  await said.waitFor({ state: 'detached' })
  await heading.waitFor()
  assert.deepEqual(errors, [])
})

test('a PDF dropped on an open score or on the tools leaves it open until “Import it”, which asks about its pages in the library', async () => {
  const { page, errors } = await openApp()
  await openSample(page, 'Ode to Joy')
  const said = page.getByRole('alert')
  const imports = said.getByRole('button', { name: 'Import it' })
  const form = page.getByRole('dialog', { name: 'Import' })
  await dropFile(page, 'piece.pdf', '%PDF-1.4')
  await said.getByText('The library imports PDFs and photos.').waitFor()
  await page.getByRole('heading', { name: 'Ode to Joy', level: 1 }).waitFor()
  await imports.click()
  await form.getByText('piece.pdf').waitFor()
  await said.waitFor({ state: 'detached' })
  await page.keyboard.press('Escape')
  await form.waitFor({ state: 'hidden' })

  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('menuitem', { name: 'Chords' }).click()
  await page.getByRole('group', { name: 'Tools' }).waitFor()
  await dropFile(page, 'another.pdf', '%PDF-1.4')
  await imports.click()
  await form.getByText('another.pdf').waitFor()
  await page.keyboard.press('Escape')
  await form.waitFor({ state: 'hidden' })

  // What was asked is not asked again as the library is come back to.
  await openSample(page, 'Ode to Joy')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await libraryListed(page)
  assert.equal(await form.isVisible(), false)
  assert.deepEqual(errors, [])
})

test('a word and a chord symbol that are being typed are kept as a file is dropped or chosen, as the browser goes back, and as the page is put away or loaded again', async () => {
  const { page, errors } = await openApp()
  await newRecorderScore(page, 'Typed')
  await page.keyboard.press('g')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  const open = async () => {
    await page.goto(address)
    await openSample(page, 'Typed')
  }
  const other = scoreToFile({ ...odeToJoy(), id: 'other', title: 'Other' })
  const otherIsOpen = () =>
    page.getByRole('heading', { name: 'Other', level: 1 }).waitFor()
  const ways: [
    key: 'w' | 'q',
    typed: string,
    kept: object,
    goes: () => Promise<unknown>,
  ][] = [
    [
      'w',
      'one',
      { lyrics: [{ verse: 1, text: 'one' }], chordSymbol: undefined },
      async () => {
        await dropFile(page, 'other.gakufu', other)
        await otherIsOpen()
      },
    ],
    [
      'q',
      'Am',
      { lyrics: [{ verse: 1, text: 'one' }], chordSymbol: 'Am' },
      async () => {
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser'),
          page.keyboard.press('Control+o'),
        ])
        await chooser.setFiles({
          name: 'other.gakufu',
          mimeType: 'application/json',
          buffer: Buffer.from(other),
        })
        await otherIsOpen()
      },
    ],
    [
      'w',
      'two',
      { lyrics: [{ verse: 1, text: 'two' }], chordSymbol: 'Am' },
      async () => {
        await page.goBack()
        await libraryListed(page)
      },
    ],
    [
      'q',
      'Dm7',
      { lyrics: [{ verse: 1, text: 'two' }], chordSymbol: 'Dm7' },
      () =>
        page.evaluate(() => {
          Object.defineProperty(document, 'visibilityState', {
            value: 'hidden',
          })
          document.dispatchEvent(new Event('visibilitychange'))
        }),
    ],
    [
      'w',
      'three',
      { lyrics: [{ verse: 1, text: 'three' }], chordSymbol: 'Dm7' },
      () => page.reload(),
    ],
  ]
  for (const [key, typed, kept, goes] of ways) {
    await open()
    await page.keyboard.press(key)
    await page.locator('.text-entry').waitFor()
    await page.keyboard.type(typed)
    await goes()
    // A score that was left is stored before it is opened again.
    await open()
    const [note] = firstVoice(await storedScore(page, 'Typed'), 0) ?? []
    const { lyrics, chordSymbol } = note ?? {}
    assert.deepEqual({ lyrics, chordSymbol }, kept)
  }
  assert.deepEqual(errors, [])
})

test('a file that is refused just as a score opens leaves the score open, with why said over it', async () => {
  const { page, errors } = await openApp()
  const row = page.getByRole('link', { name: /Ode to Joy/ })
  // The score is open at a moment of its own each time, so the file comes a
  // little sooner and later, several times over.
  for (let time = 0; time < 18; time += 1) {
    const href = await row.getAttribute('href')
    await page.evaluate(
      async ([href, wait]) => {
        location.hash = href ?? ''
        while (!document.querySelector('.editor, .opening')) {
          await new Promise(requestAnimationFrame)
        }
        await new Promise((resolve) => setTimeout(resolve, wait))
        const dataTransfer = new DataTransfer()
        dataTransfer.items.add(new File(['Not music'], 'notes.txt'))
        document.body.dispatchEvent(
          new DragEvent('drop', {
            bubbles: true,
            cancelable: true,
            dataTransfer,
          }),
        )
      },
      [href, time % 6] as const,
    )
    const said = page.getByRole('alert').getByText('notes.txt could not be')
    await said.waitFor({ timeout: 3000 })
    await page.locator('.systems svg').first().waitFor()
    await page.getByRole('link', { name: 'Back to the library' }).click()
    await libraryListed(page)
    // It is no longer news there.
    assert.equal(await said.count(), 0)
  }
  assert.deepEqual(errors, [])
})
