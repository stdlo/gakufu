// Every field of the app, on a phone: Safari there zooms the whole page into
// one whose letters are under 16 pixels.

import assert from 'node:assert/strict'
import { glob, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { Page } from 'playwright'
import { address } from './app.ts'
import { chooseFiles } from './keptBook.ts'
import { printedPdf } from './madeBook.ts'
import {
  change,
  chooseOnCircle,
  newSong,
  openApp,
  openSample,
  press,
} from './phonePage.ts'
import { soundFile } from './soundFile.ts'

const SOURCE = fileURLToPath(new URL('../../src/', import.meta.url))
const TONES = fileURLToPath(
  new URL(
    '../../../../packages/soundfont/test/fixtures/tones.sf2',
    import.meta.url,
  ),
)

const LOOKS = ['label', 'material', 'riso', 'sheer']

// Where on the page the fields of each file that has any are found. A file
// that gets its first field gets a line here, and `walk` a way to it.
const FIELDS: Record<string, string> = {
  'AppOptions.tsx': '#options [data-setting]',
  'ChoosingRows.tsx': '.rows [type=checkbox]',
  'CommandList.tsx': '.palette > input',
  'CommandMenu.tsx': '.popover .kind',
  'HelpPopover.tsx': '#help',
  'ImportedSounds.tsx': '[aria-label="Find a sound"]',
  'InstrumentsShown.tsx': '.instruments-shown',
  'App.tsx': '[type=file][hidden]',
  'Library.tsx': '.library [type=file]',
  'LibraryHeader.tsx': '#search',
  'LineBox.tsx': '.find-line',
  'ListPage.tsx': '.list-page > header > input',
  'NewScore.tsx': '#new-score',
  'PartForm.tsx': '#part-as-score',
  'PasteTab.tsx': '#paste-tab',
  'PictureMenu.tsx': '.picture-menu .finder',
  'PlayIn.tsx': '#play-in',
  'ReadElsewhere.tsx': '[name=endpoint]',
  'ReadInPage.tsx': '#import-pdf [name=pages]',
  'SharedNote.tsx': '.report [aria-label=Link]',
  'Setting.tsx': '#options .setting',
  'Speed.tsx': '#options .speed',
  'TextEntry.tsx': '.text-entry',
  'ThisScore.tsx': '.editor[data-mode] #options',
  'TypedField.tsx': '#options .field',
  'VerseText.tsx': '.verse-text',
  'WhatChanged.tsx': '.since',
  'book/CutHead.tsx': '[aria-label="Name of the book"]',
  'book/CutPiece.tsx': '[aria-label="Number or name"]',
  'book/KeepPages.tsx': '#import-pdf [name=composer]',
  'book/OneStaffField.tsx': '.one-staff',
  'book/PagesScore.tsx': '[data-help=pages] #options',
  'chords/ChordLookUp.tsx': '.chord-look-up',
  'place/PlacePanel.tsx': '#place',
  'place/ScanCode.tsx': '#place [name=code]',
  'place/panelParts.tsx': '#place [name=words]',
  'song/ChordPopover.tsx': '.chord-held',
  'song/SongText.tsx': '.song-text',
  'song/ThisSong.tsx': '[data-help=song] #options',
  'tools/Metronome.tsx': '.tempo',
  'tools/NumberInput.tsx': '.stepper',
  'tools/record/ScoreStep.tsx': '.take-title',
  'tools/record/ShortestNote.tsx': '.take-written',
  'tools/record/TakeStep.tsx': '.record .tool-line',
  'tools/Tuner.tsx': '.tuner .tool-line',
}

async function filesWithFields(): Promise<string[]> {
  const found: string[] = []
  for await (const name of glob('**/*.tsx', { cwd: SOURCE })) {
    const text = await readFile(SOURCE + name, 'utf8')
    if (/<(input|select|textarea)\b|contentEditable/.test(text)) {
      found.push(name)
    }
  }
  return found.toSorted()
}

// Has the stylesheets of every look on the page, which are fetched as each is
// chosen.
async function fetchLooks(page: Page): Promise<void> {
  await press(page, 'Options')
  for (const look of LOOKS) {
    await page.getByRole('radio', { name: new RegExp(look, 'i') }).check()
    await page.locator(`:root[data-look=${look}]`).waitFor()
  }
  await press(page, 'Close')
}

// Opens everything that has a field, and calls `look` at each.
async function walk(page: Page, look: () => Promise<void>): Promise<void> {
  const close = () =>
    page
      .locator('.popover:popover-open')
      .getByRole('button', { name: 'Close', exact: true })
      .tap()
  const lookIn = async (...names: string[]) => {
    await press(page, ...names)
    await look()
    await close()
  }
  const pickFor = async (title: string, ...lines: string[]) => {
    await press(page, `More for ${title}`)
    for (const line of lines) {
      await page.getByRole('menuitem', { name: line }).tap()
    }
  }

  await fetchLooks(page)
  await lookIn('Options')
  await press(page, 'Options')
  await page
    .locator('#options .sticker')
    .getByRole('button', { name: /^Pressing/ })
    .tap()
  await page.locator('.since select').waitFor()
  await look()
  await close()
  await lookIn('Options', 'Help')
  await lookIn('New')
  await lookIn('Import', 'Paste a tab')
  // By touch alone: a key would turn Find into a line.
  await press(page, 'Options', 'Help')
  await page.locator('#help-pdf > summary').tap()
  await press(page, 'A script, for lyrics too')
  await page.locator('[name=endpoint]').waitFor({ state: 'attached' })
  await look()
  await close()
  await press(page, 'Options', 'Turn on syncing')
  await page.locator('#place').getByText('Another server').tap()
  await look()
  await press(page, 'Scan a code')
  await page.locator('#place [name=code]').waitFor()
  await look()
  await press(page, 'Back', 'Type the words')
  await look()
  await close()
  await pickFor('Ode to Joy', 'Select')
  await look()
  await press(page, 'Cancel')
  await pickFor('Ode to Joy', 'Turn into…', 'Part as a new score')
  await look()
  await close()
  // A link that can't be copied is shown to be copied by hand.
  await page.evaluate(() =>
    Reflect.deleteProperty(Navigator.prototype, 'clipboard'),
  )
  await pickFor('Ode to Joy', 'Share')
  await page.locator('.report').waitFor()
  await look()

  await openSample(page, 'Ode to Joy')
  // Until a key is pressed, Find is a list over the page.
  await press(page, 'Options', 'Find')
  await page.locator('.palette').waitFor()
  await look()
  await page.keyboard.press('Escape')
  await page.keyboard.press('e')
  await page.keyboard.press(':')
  await page.locator('.find-line').waitFor()
  await look()
  await page.keyboard.press('Escape')
  await page.keyboard.press('z')
  await press(page, 'Options')
  await page.locator('.sounds > summary').tap()
  await page.locator('input[accept=".sf2,.sf3"]').setInputFiles(TONES)
  await page.getByRole('region', { name: 'Test tones' }).waitFor()
  await look()
  await close()
  await change(page, 'Fingering')
  await press(page, 'Settings')
  await page.getByRole('menuitem', { name: 'Look up a chord' }).tap()
  await look()
  await close()
  await change(page, 'Fingering')
  // A note with no word is asked for the verses as text first.
  await chooseOnCircle(page, 'More')
  await press(page, 'Word')
  await page.locator('.verse-text').waitFor()
  await look()
  await press(page, 'Cancel')
  await page.locator('.text-entry').waitFor()
  await look()
  await change(page, 'Measure')
  await look()
  await close()
  await change(page, 'Play in')
  await look()
  await close()

  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await fetchLooks(page)
  await press(page, 'New')
  await page.locator('#new-score').getByText('List', { exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('Lesson')
  await look()
  await press(page, 'Make a list')
  await page.locator('.list-page').waitFor()
  await look()
  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await fetchLooks(page)
  await chooseFiles(page, printedPdf(2))
  await page.locator('#import-pdf [name=composer]').waitFor()
  await look()
  await press(page, 'Keep')
  await page.locator('.pages canvas[data-drawn]').first().waitFor()
  await page.keyboard.press('Escape')
  await lookIn('Options')
  await page.getByRole('link', { name: 'Back to the library' }).tap()
  await pickFor('Printed', 'Cut into pieces')
  await page.getByLabel('Name of the book').waitFor()
  await look()

  await page.goto(address)
  await page.getByRole('link', { name: /Ode to Joy/ }).waitFor()
  await fetchLooks(page)
  await newSong(page)
  await lookIn('Options')
  await page.locator('.song section').getByRole('button').first().tap()
  await look()
  await close()
  await press(page, 'Edit')
  await look()

  await page.goto(`${address}#/tools/metronome`)
  await page.locator('.metronome').waitFor()
  await look()
  await press(page, 'Tuner')
  await look()
  await lookIn('Options')
  await press(page, 'Record')
  const record = page.getByRole('main')
  await record
    .getByLabel('Beat to play to')
    .selectOption({ label: 'To a click' })
  await look()
  await page
    .getByLabel('Import sound')
    .setInputFiles(soundFile([[72, 0.5, 0.95]], 1.5))
  await page.locator('.timeline').waitFor()
  const steps = record.getByRole('navigation', { name: 'Steps' })
  await steps.getByText('Score').tap()
  await page.locator('.take-written').waitFor()
  await look()
}

test('no field on a phone, in any look, has letters that Safari would zoom into', async () => {
  const { page, errors } = await openApp()
  const seen = new Set<string>()
  await walk(page, async () => {
    const { shown, small } = await page.evaluate(
      ({ places, looks }) => {
        const root = document.documentElement
        const fields = 'input, select, textarea, [contenteditable]'
        const { look: chosen } = root.dataset
        const small = looks.flatMap((look) => {
          root.dataset.look = look
          return [...document.querySelectorAll(fields)]
            .filter(
              (field) =>
                Number.parseFloat(getComputedStyle(field).fontSize) < 16,
            )
            .map((field) => `${look}: ${field.outerHTML}`)
        })
        root.dataset.look = chosen
        const shown = Object.entries(places)
          .filter(([, place]) =>
            [...document.querySelectorAll(place)].some(
              (box) => box.matches(fields) || box.querySelector(fields),
            ),
          )
          .map(([file]) => file)
        return { shown, small }
      },
      { places: FIELDS, looks: LOOKS },
    )
    assert.deepEqual(small, [])
    for (const file of shown) seen.add(file)
  })
  // “People” and “Beta features” are for a server's admin alone, and are
  // tested with one, in `placePeople.test.ts`.
  seen.add('place/PeoplePanel.tsx').add('place/FeaturesPanel.tsx')
  const withFields = await filesWithFields()
  const notSeen = withFields.filter((file) => !seen.has(file))
  assert.deepEqual(
    notSeen,
    [],
    `No field of ${notSeen.join(', ')} was looked at. Give a file with its ` +
      'first field a line in FIELDS, and `walk` a step that opens it.',
  )
  const noLonger = [...seen].filter((file) => !withFields.includes(file))
  assert.deepEqual(
    noLonger,
    [],
    `${noLonger.join(', ')} has no field any more: take its line out of FIELDS.`,
  )
  assert.deepEqual(errors, [])
})
