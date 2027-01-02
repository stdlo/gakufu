// Song sheets: words with chords over them, from the library to the sheet that
// is played from, and what changes one.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { chromiumOnly, clipboardPermissions } from '@gakufu/test-browser'
import type { Page } from 'playwright'
import { address } from './app.ts'
import { moved, places, swipe, swipeToRest, tapWith } from './phonePage.ts'
import {
  button,
  chords,
  COMPUTER,
  facts,
  openApp,
  openRow,
  PAPER_KITES,
  paste,
  PHONE,
  press,
  row,
  shapes,
  sheet,
  toLibrary,
} from './songPage.ts'

test('a pasted song is in the library as a song and by whom, is found by either, and is copied, deleted, and put back as a score is', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  assert.equal(await page.title(), 'Paper Kites · Gakufu')
  await toLibrary(page)
  await row(page, 'Paper Kites').getByText('Song by The Attic · ').waitFor()

  const search = page.getByRole('searchbox')
  for (const [typed, count] of [
    ['kites', 1],
    ['attic', 1],
    ['cellar', 0],
  ] as const) {
    await search.fill(typed)
    assert.equal(await row(page, 'Paper Kites').count(), count, typed)
  }
  await search.fill('')

  const more = page.getByRole('button', { name: 'More for Paper Kites' })
  await more.click()
  await page.getByRole('menuitem', { name: 'Duplicate' }).click()
  await row(page, 'Copy of Paper Kites').waitFor()
  await more.click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await row(page, 'Paper Kites').waitFor({ state: 'detached' })
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Deleted “Paper Kites”.' })
    .getByRole('button', { name: 'Undo' })
    .click()
  await openRow(page, 'Paper Kites')
  assert.equal((await chords(page)).length, 14)
  assert.deepEqual(errors, [])
})

test('a capo typed as 0 with a pasted song is none, whatever the sheet says', async () => {
  const { page, errors } = await openApp()
  await button(page, 'Import').click()
  await button(page, 'Paste a tab').click()
  await page.getByLabel('Tab or chord sheet').fill(PAPER_KITES)
  await page.getByLabel('Capo').fill('0')
  await button(page, 'Make it').click()
  await sheet(page).waitFor()
  assert.equal(await facts(page), '= 96')
  assert.deepEqual(errors, [])
})

test('a tab under the names of its strings is a score, one longer than any song too', async () => {
  const { page, errors } = await openApp()
  const row = `|${'-'.repeat(32)}|${'-'.repeat(31)}|`
  const system = ['e', 'B', 'G', 'D', 'A', 'E']
    .map((name) => `${name}${name === 'e' ? row.replace('-', '3') : row}`)
    .join('\n')
  const systems = Array.from({ length: 130 }, () => system)
  await button(page, 'Import').click()
  await button(page, 'Paste a tab').click()
  await page
    .getByLabel('Tab or chord sheet')
    .fill(['E A D G B E', ...systems].join('\n\n'))
  await page.getByLabel('Title').fill('Ladder')
  await button(page, 'Make it').click()
  await page.locator('.systems svg').first().waitFor()
  assert.deepEqual(errors, [])
})

test('“New” begins an empty song, with its text open to be typed, and what is typed is kept', async () => {
  const { page, errors } = await openApp()
  await button(page, 'New').click()
  await page.getByText('Song', { exact: true }).click()
  await button(page, 'Make a song').click()
  assert.equal(
    await page.getByRole('alert').textContent(),
    'A song needs a title.',
  )
  await page.getByLabel('Title').fill('Small Hours')
  await page.getByLabel('Artist').fill('The Attic')
  await button(page, 'Make a song').click()
  const text = page.getByLabel('Words, chords, and riffs')
  await text.fill('[Verse 1]\nAm       C\nThe clock is slow')
  // Each letter is on the sheet as it is typed.
  await sheet(page).getByRole('heading', { name: 'Verse 1' }).waitFor()
  assert.deepEqual(await chords(page), ['Am', 'C'])

  await toLibrary(page)
  await row(page, 'Small Hours').getByText('Song by The Attic').waitFor()
  await page.reload()
  await openRow(page, 'Small Hours')
  assert.deepEqual(await chords(page), ['Am', 'C'])
  assert.deepEqual(errors, [])
})

test('on a phone each chord stands over its syllable however its line breaks, and a riff is slid to and never breaks', async () => {
  const { page, errors } = await openApp(PHONE)
  await paste(page)
  const placed = await sheet(page)
    .locator('.words .chunk')
    .evaluateAll((chunks) =>
      chunks.map((chunk) => {
        const chord = chunk.querySelector('.chord')
        const under = chunk.querySelector('.under')
        if (!chord || !under) throw new Error('A chord with no words')
        const over = chord.getBoundingClientRect()
        const words = under.getBoundingClientRect()
        return {
          chord: chord.textContent,
          letters: under.textContent?.trim(),
          isOver:
            Math.abs(over.left - words.left) < 1 &&
            over.bottom <= words.top + 1,
        }
      }),
    )
  assert.deepEqual(placed.slice(0, 6), [
    { chord: 'G', letters: 'Paper', isOver: true },
    { chord: 'Em', letters: 'above', isOver: true },
    { chord: 'F', letters: 'tied', isOver: true },
    { chord: 'F', letters: 'Hold', isOver: true },
    { chord: 'G/B', letters: 'count', isOver: true },
    { chord: 'N.C.', letters: 'ten,', isOver: true },
  ])

  // The words are in one column that nothing is wider than.
  const {
    inner,
    page: whole,
    rows,
  } = await sheet(page).evaluate((page) => {
    const riff = page.querySelector('.riff')
    const first = page.querySelector('.words')
    if (!riff || !first) throw new Error('No riff or no words')
    const lineHeight = Number.parseFloat(getComputedStyle(riff).lineHeight)
    return {
      inner: riff.scrollWidth > riff.clientWidth,
      page: document.documentElement.scrollWidth,
      rows: Math.round(riff.clientHeight / lineHeight),
    }
  })
  assert.deepEqual({ inner, whole, rows }, { inner: true, whole: 390, rows: 3 })
  assert.deepEqual(errors, [])
})

for (const [where, viewport] of [
  ['a phone', PHONE],
  ['a computer', COMPUTER],
] as const) {
  test(`on ${where} two chords close together stand apart, over words and alone`, async () => {
    const { page, errors } = await openApp(viewport)
    const text = '[Verse]\n  G D\nhello there\n\n[Chorus]\n[G][D]'
    await paste(page, `Small Hours\n\n${text}`)
    assert.deepEqual(await chords(page), ['G', 'D', 'G', 'D'])
    const places = await sheet(page)
      .locator('section .chord')
      .evaluateAll((all) =>
        all.map((chord) => {
          const { left, right } = chord.getBoundingClientRect()
          return { left, right }
        }),
      )
    for (const [index, isOver] of [
      [0, 'over words'],
      [2, 'alone'],
    ] as const) {
      const gap = (places[index + 1]?.left ?? 0) - (places[index]?.right ?? 0)
      assert.ok(gap >= 6, `${gap} px between two ${isOver}`)
    }
    assert.deepEqual(errors, [])
  })
}

test('the size of the words and whose shapes are shown are chosen on the sheet, and stay as chosen', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  const size = () =>
    sheet(page)
      .locator('.words')
      .first()
      .evaluate((words) => Number.parseFloat(getComputedStyle(words).fontSize))
  const before = await size()
  await button(page, 'Larger words').click()
  await button(page, 'Larger words').click()
  const larger = await size()
  assert.ok(larger > before * 1.15, `${before} to ${larger}`)

  // The shape the sheet gives is first, as the sheet has it.
  assert.deepEqual(await shapes(page), ['F', 'G', 'Em', 'G/B'])
  const first = page
    .getByRole('list', { name: 'Chord shapes' })
    .getByRole('img')
    .first()
  assert.equal(await first.getAttribute('aria-label'), 'Frets x x 3 2 1 1')
  assert.equal(await facts(page), 'Capo 2 · = 96')

  // A piano has no capo, so its chords are named as they sound.
  await button(page, 'Piano').click()
  assert.deepEqual(await shapes(page), ['G', 'A', 'F#m', 'A/C#'])
  assert.equal(await facts(page), '= 96')

  await button(page, 'None').click()
  assert.deepEqual(await shapes(page), [])
  await page.reload()
  await sheet(page).waitFor()
  assert.equal(await size(), larger)
  assert.deepEqual(await shapes(page), [])
  assert.deepEqual(errors, [])
})

test('a press on a chord shows its shape there and plays it, and a new name goes there or everywhere', async () => {
  const { page, errors } = await openApp()
  await page.evaluate(() => {
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function startCounted(when) {
      document.body.dataset.played = String(
        Number(document.body.dataset.played ?? 0) + 1,
      )
      start.call(this, when)
    }
  })
  await paste(page)
  const verse = sheet(page).locator('section').nth(1)
  await button(verse, 'F').first().click()
  const popover = page.getByRole('dialog', { name: 'Chord' })
  assert.equal(
    await popover.getByRole('img').getAttribute('aria-label'),
    'Frets x x 3 2 1 1',
  )
  await page.locator('body[data-played="4"]').waitFor()

  const name = popover.getByLabel('Make it')
  await name.fill('H9')
  await button(popover, 'Here').click()
  await popover.getByText('“H9” is no chord’s name.').waitFor()
  await name.fill('Fmaj7')
  await button(popover, 'Here').click()
  await popover.waitFor({ state: 'hidden' })
  assert.deepEqual(await chords(page), [
    ...['G', 'Em', 'G', 'Em', 'Fmaj7', 'F', 'G/B', 'N.C.', 'F', 'G'],
    ...['G', 'Em', 'F', 'G'],
  ])

  await button(verse, 'F').click()
  await name.fill('Fmaj7')
  await popover.getByRole('button', { name: /^Everywhere/ }).click()
  assert.deepEqual(await chords(page), [
    ...['G', 'Em', 'G', 'Em', 'Fmaj7', 'Fmaj7', 'G/B', 'N.C.', 'Fmaj7', 'G'],
    ...['G', 'Em', 'Fmaj7', 'G'],
  ])
  assert.deepEqual(errors, [])
})

test('a chord’s new name that is being typed is taken by the key that saves, as Enter takes it, and as the browser goes back, and one that is no chord’s is refused where it is', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  const popover = page.getByRole('dialog', { name: 'Chord' })
  const name = popover.getByLabel('Make it')
  const verse = sheet(page).locator('section').nth(1)
  await button(verse, 'Em').click()
  await name.fill('H9')
  await page.keyboard.press('Control+s')
  await popover.getByText('“H9” is no chord’s name.').waitFor()
  assert.equal(await name.inputValue(), 'H9')
  await name.fill('Am7')
  await page.keyboard.press('Control+s')
  await page
    .getByRole('status')
    .getByText('Saved. Every change is kept as you make it.')
    .waitFor()
  await button(verse, 'F').last().click()
  await name.fill('Dm')
  await page.goBack()
  await openRow(page, 'Paper Kites')
  assert.deepEqual((await chords(page)).slice(2, 7), [
    ...['G', 'Am7', 'F', 'Dm', 'G/B'],
  ])
  assert.deepEqual(errors, [])
})

test('a chord of a section that is named again says that its new name goes to the repeats too', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  const popover = page.getByRole('dialog', { name: 'Chord' })
  await button(sheet(page).locator('section').nth(2), 'F').click()
  await popover.getByLabel('Make it').fill('Dm')
  await button(popover, 'Here and in the repeats').click()
  assert.deepEqual((await chords(page)).slice(8), [
    ...['Dm', 'G', 'G', 'Em', 'Dm', 'G'],
  ])
  assert.deepEqual(errors, [])
})

test('a shape for four strings that a sheet gives is not shown as a guitar’s', async () => {
  const { page, errors } = await openApp()
  await paste(page, 'Small Hours\n\n{define: C frets 0 0 0 3}\n\nC\nla la')
  await button(sheet(page).locator('section'), 'C').click()
  assert.equal(
    await page
      .getByRole('dialog', { name: 'Chord' })
      .getByRole('img')
      .getAttribute('aria-label'),
    'Frets x 3 2 0 1 0',
  )
  assert.deepEqual(errors, [])
})

test('a song for twelve strings opens with every chord and no shape looked for', async () => {
  const { page, errors } = await openApp()
  const song = {
    id: '',
    schemaVersion: 1,
    title: 'Small Hours',
    tuning: [28, 33, 38, 43, 47, 52, 40, 45, 50, 55, 59, 64],
    sections: [
      {
        lines: [
          { kind: 'words', text: 'la la', chords: [{ at: 0, name: 'C' }] },
        ],
      },
    ],
  }
  await openFile(
    page,
    'Small Hours.gakufu',
    Buffer.from(JSON.stringify({ format: 'gakufu-song', song })),
  )
  await sheet(page).waitFor()
  assert.deepEqual(await chords(page), ['C'])
  assert.deepEqual(await shapes(page), [])
  await button(sheet(page), 'C').click()
  await page
    .getByRole('dialog', { name: 'Chord' })
    .getByText('No shape is known for it.')
    .waitFor()
  assert.deepEqual(errors, [])
})

test('a song of very many chords has the shapes of the first fifty at its top, and every chord over its words', async () => {
  const { page, errors } = await openApp()
  const names = ['', 'm', '7', 'm7', 'maj7', 'sus4', 'dim', 'aug'].flatMap(
    (kind) => ['C', 'D', 'E', 'F', 'G', 'A', 'B'].map((root) => root + kind),
  )
  assert.equal(names.length, 56)
  const lines = names.map((name) => `[${name}]la`)
  await paste(page, ['Small Hours', '', '[Verse]', ...lines].join('\n'))
  assert.deepEqual(await chords(page), names)
  assert.deepEqual(await shapes(page), names.slice(0, 50))
  await button(sheet(page).locator('section'), 'Baug').click()
  await page.getByRole('dialog', { name: 'Chord' }).getByRole('img').waitFor()
  assert.deepEqual(errors, [])
})

test('a song moves by half steps and by a capo from the sheet and from Find, and each change is undone and done again', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  const inVerse = async () => (await chords(page)).slice(2, 5)
  assert.deepEqual(await inVerse(), ['G', 'Em', 'F'])
  await button(page, 'Down a semitone').click()
  await button(page, 'Down a semitone').click()
  assert.deepEqual(await inVerse(), ['F', 'Dm', 'Eb'])
  await page.keyboard.press('u')
  await page.keyboard.press('u')
  assert.deepEqual(await inVerse(), ['G', 'Em', 'F'])
  assert.equal(await button(page, 'Undo').isDisabled(), true)
  await page.keyboard.press('Shift+U')
  assert.deepEqual(await inVerse(), ['F#', 'D#m', 'E'])
  await page.keyboard.press('Control+z')

  // The song sounds as it did, so its chords are others.
  await page.keyboard.press(':')
  await page.locator('.find-line').waitFor()
  await page.keyboard.type('capo 4')
  await page.getByText('Capo 4, in the same key').waitFor()
  await page.keyboard.press('Enter')
  assert.deepEqual(await inVerse(), ['F', 'Dm', 'Eb'])
  assert.match((await facts(page)) ?? '', /^Key of D major · Capo 4 · /)

  await page.keyboard.press('Control+k')
  await page.keyboard.type('tempo')
  await page.keyboard.press('Enter')
  await page.keyboard.type('120')
  await page.keyboard.press('Enter')
  assert.match((await facts(page)) ?? '', /= 120$/)

  // The other way to move a capo leaves the chords as they are.
  await button(page, 'Options').click()
  const song = page.getByRole('tabpanel', { name: 'This song' })
  await song.getByLabel('Capo').selectOption('Fret 1')
  await button(song, 'Same chords').click()
  assert.deepEqual(await inVerse(), ['F', 'Dm', 'Eb'])
  assert.match((await facts(page)) ?? '', / · Capo 1 · /)
  // The browser tells that a popover closed a moment after it has, and Options
  // then clears what was said. Nobody types a whole line within that moment.
  const closed = page.evaluate(() =>
    new Promise((resolve) => {
      const panel = document.querySelector('#options')
      panel?.addEventListener('toggle', resolve, { once: true })
    }).then(() => true),
  )
  await page.keyboard.press('Escape')
  await closed

  await page.keyboard.press(':')
  await page.locator('.find-line').waitFor()
  await page.keyboard.type('capo 40')
  await page.keyboard.press('Enter')
  await page
    .getByText('Type a fret from 1 to 12, or 0 for none.')
    .first()
    .waitFor()
  assert.deepEqual(errors, [])
})

test('the text of a song is changed with the song beside it, and undone as one change once it is closed', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  await page.keyboard.press('e')
  const text = page.getByLabel('Words, chords, and riffs')
  const before = await text.inputValue()
  await text.fill(before.replace('Autumn has', 'Winter had'))
  await sheet(page).getByText('Winter').waitFor()
  const box = await text.boundingBox()
  const words = await sheet(page).boundingBox()
  assert.ok(box && words && words.x + words.width <= box.x)
  await text.press('Escape')
  await text.waitFor({ state: 'detached' })
  await page.keyboard.press('u')
  await sheet(page).getByText('Autumn').waitFor()
  assert.equal(await sheet(page).getByText('Winter').count(), 0)
  assert.deepEqual(errors, [])
})

test('a text that can’t be read is not closed or left with what was typed since, unless that is asked for', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  await page.keyboard.press('e')
  const text = page.getByLabel('Words, chords, and riffs')
  const before = await text.inputValue()
  const bridge = '[Bridge]\nHold the lane'
  const unread = `${before}\n${'la '.repeat(1000)}\n${bridge}`
  await text.fill(unread)
  await page.getByText(/is too long/).waitFor()
  const asks = page.getByText('What was typed since would be lost.')
  const isKept = async (how: string) => {
    await asks.waitFor()
    assert.equal(await text.inputValue(), unread, how)
    // Typing on takes the question away.
    await text.press('End')
    await text.press('x')
    await asks.waitFor({ state: 'detached' })
    await text.fill(unread)
  }
  await text.press('Escape')
  await isKept('Escape')
  await button(
    page.getByRole('region', { name: 'Text of the song' }),
    'Close',
  ).click()
  await isKept('Close')
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await isKept('the way to the library')
  await page.evaluate(() => history.back())
  await isKept('Back')

  // What would write the text anew is refused.
  await button(page, 'Up a semitone').click()
  await page
    .getByText('The text can’t be read yet. Mend it or close it first.')
    .waitFor()
  assert.equal(await text.inputValue(), unread)
  assert.equal((await chords(page))[0], 'G')

  // The browser asks before the page is closed.
  const asked = page.waitForEvent('dialog')
  await page.close({ runBeforeUnload: true })
  const dialog = await asked
  assert.equal(dialog.type(), 'beforeunload')
  await dialog.dismiss()

  // Mended, it closes as any text does.
  await text.fill(`${before}\n${bridge}`)
  await text.press('Escape')
  await text.waitFor({ state: 'detached' })
  await sheet(page).getByRole('heading', { name: 'Bridge' }).waitFor()

  await page.keyboard.press('e')
  await text.fill(unread.replace('Hold', 'Leave'))
  await text.press('Escape')
  await button(page, 'Close anyway').click()
  await text.waitFor({ state: 'detached' })
  await sheet(page).getByText('Hold the lane').waitFor()
  assert.deepEqual(errors, [])
})

test('a strum pattern is on the sheet only once one is added, for the whole song or for a section', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  const strums = sheet(page).getByRole('list', { name: 'Strum patterns' })
  assert.equal(await strums.count(), 0)
  await button(page, 'Options').click()
  const song = page.getByRole('tabpanel', { name: 'This song' })
  await song.getByText('Strum pattern', { exact: true }).click()
  const add = song.getByRole('button', { name: /^1 down, / })
  await add.first().click()
  await strums.getByText('Whole song', { exact: true }).waitFor()
  await song.getByLabel('Add one for').selectOption('Chorus')
  await add.last().click()
  await strums.getByText('Chorus', { exact: true }).waitFor()
  assert.equal(await strums.getByRole('listitem').count(), 2)

  await button(song, 'Remove Whole song').click()
  assert.equal(await strums.getByRole('listitem').count(), 1)
  await button(song, 'Remove Chorus').click()
  await strums.waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})

test('the tempo of a song stands over it with the note it counts, a dotted one in 6/8', async () => {
  const { page, errors } = await openApp()
  await paste(page, 'Small Hours\nTime: 6/8\nTempo: 60\n\nG D\nla la')
  assert.equal(await facts(page), '= 60')
  const beat = sheet(page).locator('.facts').getByRole('img')
  assert.equal(await beat.getAttribute('aria-label'), 'dotted quarter note')
  assert.deepEqual(errors, [])
})

test('a strum pattern is drawn a beat at a time, its triplets under a 3, and is said in words', async () => {
  const { page, errors } = await openApp()
  const strums = [
    {
      part: 'Verse',
      tempo: 72,
      division: 8,
      triplets: true,
      strokes: ['down', 'ring', 'up', 'down', 'up', 'rest'],
    },
    { part: 'Chorus', tempo: 90, division: 8, strokes: ['down', 'up'] },
  ]
  const song = {
    id: '',
    schemaVersion: 1,
    title: 'Small Hours',
    strums,
    sections: [{ lines: [{ kind: 'words', text: 'la', chords: [] }] }],
  }
  await openFile(
    page,
    'Small Hours.gakufu',
    Buffer.from(JSON.stringify({ format: 'gakufu-song', song })),
  )
  const patterns = sheet(page)
    .getByRole('list', { name: 'Strum patterns' })
    .getByRole('button')
  await patterns.first().waitFor()
  const drawn = await patterns.evaluateAll((all) =>
    all.map((pattern) => ({
      says: pattern.querySelector('.detail')?.textContent,
      inBeatsOf: pattern.querySelector('.tempo-mark svg')?.ariaLabel,
      inWords: pattern.querySelector('.strum-arrows')?.ariaLabel,
      beats: [...pattern.querySelectorAll('.beat')].map((beat) =>
        [...beat.querySelectorAll('.three, .step')]
          .map(({ textContent }) => textContent)
          .join(' '),
      ),
    })),
  )
  assert.deepEqual(drawn, [
    {
      says: 'Verse · = 72 · 3 to a beat',
      inBeatsOf: 'quarter note',
      inWords: 'Triplets: 1 down, trip miss, let up, 2 down, trip up, let stop',
      beats: ['3 1 trip let', '3 2 trip let'],
    },
    {
      says: 'Chorus · = 90',
      inBeatsOf: 'quarter note',
      inWords: '1 down, & up',
      beats: ['1 &'],
    },
  ])
  assert.deepEqual(errors, [])
})

test('how to play a song stands over it, folded to a line, and who typed it stands under it', async () => {
  const { page, errors } = await openApp(PHONE)
  const howToPlay =
    'Let the last chord of each line ring on into the next one, and mute the verse.'
  const typedBy = 'Tabbed by a_neighbour'
  await paste(
    page,
    `Small Hours\nCapo 2\n${typedBy}\n${howToPlay}\n\n[Verse]\nG D\nla la`,
  )
  assert.equal(await facts(page), 'Capo 2')
  const remark = button(sheet(page), howToPlay)
  const drawn = () =>
    remark.evaluate((remark) => ({
      height: remark.clientHeight,
      isCut: remark.scrollWidth > remark.clientWidth,
    }))
  const folded = await drawn()
  assert.equal(folded.isCut, true)
  // Nothing opens on paper, so there it is whole.
  await page.emulateMedia({ media: 'print' })
  assert.equal((await drawn()).isCut, false)
  await page.emulateMedia({ media: 'screen' })
  await remark.tap()
  const open = await drawn()
  assert.equal(open.isCut, false)
  assert.ok(open.height > folded.height, `${folded.height} to ${open.height}`)

  const under = sheet(page).getByText(typedBy)
  const [words, credit] = [
    await sheet(page).locator('.words').boundingBox(),
    await under.boundingBox(),
  ]
  assert.ok(words && credit && credit.y > words.y + words.height)
  // It is where it was typed in the song's text.
  await button(page, 'Write').tap()
  assert.match(
    await page
      .getByRole('textbox', { name: 'Words, chords, and riffs' })
      .inputValue(),
    /^# Tabbed by a_neighbour\n/,
  )
  assert.deepEqual(errors, [])
})

test('a song is renamed in “This song”, and its row has the new name', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  await button(page, 'Options').click()
  const song = page.getByRole('tabpanel', { name: 'This song' })
  await song.getByLabel('Title').fill('Kites of Paper')
  await song.getByLabel('Artist').fill('The Cellar')
  await song.getByLabel('Artist').press('Enter')
  await page.keyboard.press('Escape')
  await toLibrary(page)
  await row(page, 'Kites of Paper').getByText('Song by The Cellar').waitFor()
  assert.equal(await row(page, 'Paper Kites').count(), 0)
  assert.deepEqual(errors, [])
})

test('what is still being typed in “This song” is taken before one of its buttons acts, and what can’t be is as it was, with why', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  await button(page, 'Options').click()
  const options = page.getByRole('dialog', { name: 'Options' })
  const title = options.getByLabel('Title')
  const said = options.getByRole('status')
  await options.getByLabel('Tempo').fill('fast')
  await button(options, 'Duplicate').click()
  await said.getByText('Type beats a minute, up to 400').waitFor()
  assert.equal(await options.getByLabel('Tempo').inputValue(), '96')
  await title.fill('')
  await title.press('Enter')
  await said.getByText('A song needs a title.').waitFor()
  assert.equal(await title.inputValue(), 'Paper Kites')

  await title.fill('Kites')
  await button(options, 'Duplicate').click()
  await page.waitForFunction(() => document.title === 'Copy of Kites · Gakufu')
  await button(page, 'Options').click()
  await title.fill('Kites Again')
  await page.goBack()
  await page.waitForFunction(() => document.title === 'Kites · Gakufu')
  await toLibrary(page)
  await row(page, 'Kites Again').waitFor()
  assert.deepEqual(errors, [])
})

test('a fret that is chosen for the capo and not set is not there when “This song” is opened again', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  await button(page, 'Options').click()
  const capo = page
    .getByRole('tabpanel', { name: 'This song' })
    .getByLabel('Capo')
  await capo.selectOption('Fret 5')
  await page.keyboard.press('Escape')
  await button(page, 'Options').click()
  assert.equal(await capo.inputValue(), '2')
  assert.deepEqual(errors, [])
})

test('what a pasted sheet left out is said once, in a line that opens', async () => {
  const { page, errors } = await openApp()
  await paste(page, `${PAPER_KITES}\n\nPlease rate this tab\n`)
  const told = page.getByRole('complementary', { name: 'What was read' })
  await told.locator('summary').click()
  assert.notEqual(await told.getByRole('listitem').count(), 0)
  await page.reload()
  await sheet(page).waitFor()
  assert.equal(await told.count(), 0)
  assert.deepEqual(errors, [])
})

test('the full screen takes the bars off a song on a phone and a tap in its middle brings them back, with every word where it was', async () => {
  const { page, errors } = await openApp(PHONE)
  await paste(page)
  const words = sheet(page).locator('.words').first()
  const at = async () => (await words.boundingBox())?.y
  const before = await at()
  await button(page, 'Full screen').tap()
  await foot(page).waitFor({ state: 'hidden' })
  assert.equal(await at(), before)
  await tapAt(page, 1 / 2)
  await foot(page).waitFor()
  assert.equal(await at(), before)
  assert.deepEqual(errors, [])
})

test(
  'two fingers on a song make its words larger, with no line wider than the screen and the bars as they are',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp(PHONE)
    await paste(page, LONG)
    const drawn = () =>
      sheet(page).evaluate((page) => ({
        size: Number.parseFloat(
          getComputedStyle(page.querySelector('.words') ?? page).fontSize,
        ),
        zoom: window.visualViewport?.scale,
        across: page.scrollWidth,
      }))
    const before = await drawn()
    const bars = await foot(page).boundingBox()
    await swipe(
      page,
      { from: { x: 145, y: 400 }, to: { x: 120, y: 400 } },
      { from: { x: 245, y: 400 }, to: { x: 270, y: 400 } },
    )
    const { size, ...rest } = await drawn()
    assert.equal(Math.round((size / before.size) * 100), 150)
    assert.deepEqual(rest, { zoom: 1, across: before.across })
    assert.deepEqual(await foot(page).boundingBox(), bars)
    assert.deepEqual(errors, [])
  },
)

test(
  'two fingers tapped on a song undo its last change and three do it again, and say so',
  chromiumOnly('Only Chromium lets a test put several fingers down'),
  async () => {
    const { page, errors } = await openApp(PHONE)
    await paste(page)
    const inVerse = async () => (await chords(page)).slice(2, 5)
    await button(page, 'Options').tap()
    await button(page, 'Down a semitone').tap()
    await button(page, 'Down a semitone').tap()
    await page.keyboard.press('Escape')
    assert.deepEqual(await inVerse(), ['F', 'Dm', 'Eb'])
    const two = [
      { x: 150, y: 400 },
      { x: 240, y: 430 },
    ]
    await tapWith(page, two)
    await page.getByRole('status').getByText('Undone.').waitFor()
    assert.deepEqual(await inVerse(), ['F#', 'D#m', 'E'])
    await tapWith(page, [...two, { x: 300, y: 380 }])
    await page.getByRole('status').getByText('Redone.').waitFor()
    assert.deepEqual(await inVerse(), ['F', 'Dm', 'Eb'])
    assert.deepEqual(errors, [])
  },
)

test(
  'a finger drawn over the bars of a song moves nothing, and one over its words the words alone',
  chromiumOnly('Only Chromium lets a test draw a finger across the screen'),
  async () => {
    const { page, errors } = await openApp(PHONE)
    await paste(page, LONG)
    const start = await places(page)
    const swipeUpFrom = (y: number) =>
      swipeToRest(page, { from: { x: 195, y }, to: { x: 195, y: y - 200 } })
    await swipeUpFrom(PHONE.height - 20)
    assert.deepEqual(moved(start, await places(page)), [])
    await swipeUpFrom(PHONE.height / 2)
    assert.deepEqual(moved(start, await places(page)), ['song down'])
    assert.deepEqual(errors, [])
  },
)

const foot = (page: Page) =>
  page.getByRole('toolbar', { name: 'Song', exact: true })

// Taps a phone's screen half way down, so far across.
async function tapAt(page: Page, across: number): Promise<void> {
  await page.touchscreen.tap(PHONE.width * across, PHONE.height / 2)
}

// Several screens of a song on a phone.
const LONG = [
  'Long Song',
  ...Array.from(
    { length: 20 },
    (_, index) =>
      `\n[Verse ${index + 1}]\nG        Em\nVerse ${index + 1} of the paper kites\nF          G\nTied to a garden chair`,
  ),
].join('\n')

// Makes a list of these and opens the first of them, to be read.
async function readList(page: Page, titles: string[]): Promise<void> {
  await toLibrary(page)
  await press(button(page, 'New'))
  await page.locator('#new-score').getByText('List', { exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('Evening')
  await press(button(page, 'Make a list'))
  for (const title of titles) {
    await press(button(page, `Add ${title}`))
    await button(page, `Move ${title}`).waitFor()
  }
  await press(button(page, 'Read'))
}

test('a line typed at a song brings its bars back, and is where the letters go', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  await page.keyboard.press('r')
  await button(page, 'Undo').waitFor({ state: 'hidden' })
  await page.keyboard.press(':')
  await page.keyboard.type('capo 3')
  await page.getByText('Capo 3, in the same key').waitFor()
  await page.keyboard.press('Enter')
  assert.match((await facts(page)) ?? '', /^Key of D major · Capo 3 · /)
  assert.deepEqual(errors, [])
})

test('in a list a song on the full screen turns by a tap on a side, goes on to the next at its end, and is where it was left when it is gone back to', async () => {
  const { page, errors } = await openApp(PHONE)
  await paste(page, LONG)
  await readList(page, ['Long Song', 'Ode to Joy'])
  const bar = page.locator('.editor:not(.opening) .list-steps')
  await bar.getByText('1 of 2').waitFor()
  assert.ok(await foot(page).isVisible())
  const from = () =>
    page.locator('.song').evaluate((song) => Math.round(song.scrollTop))
  assert.equal(await from(), 0)
  await press(button(page, 'Full screen'))
  await foot(page).waitFor({ state: 'hidden' })
  await tapAt(page, 5 / 6)
  const second = await from()
  assert.ok(second > 0)
  await tapAt(page, 5 / 6)
  const third = await from()
  assert.ok(third > second)
  await tapAt(page, 1 / 6)
  // It starts a line sooner where the screen has room for one more.
  const sooner = second - (await from())
  assert.ok(sooner >= 0 && sooner < 30, `${sooner} px sooner`)

  // Past its last line comes the score.
  while (await page.locator('.song').count()) await tapAt(page, 5 / 6)
  await page.locator('.list-steps').getByText('2 of 2').waitFor()
  const left = await page.evaluate(() => sessionStorage.length)
  assert.notEqual(left, 0)
  await press(button(page, 'Previous score'))
  await bar.getByText('1 of 2').waitFor()
  assert.ok((await from()) > second)
  assert.deepEqual(errors, [])
})

test('in a list a song is turned by the keys a pedal sends and left by Shift with Page Down, its way back is to the list, and the library counts it as a song', async () => {
  const { page, errors } = await openApp()
  await paste(page, LONG)
  await readList(page, ['Ode to Joy', 'Long Song'])
  const bar = page.locator('.editor:not(.opening) .list-steps')
  await bar.getByText('1 of 2').waitFor()
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('Shift+PageDown')
  await bar.getByText('2 of 2').waitFor()
  const top = () => page.locator('.song').evaluate((song) => song.scrollTop)
  await page.keyboard.press('ArrowRight')
  const turned = await top()
  assert.ok(turned > 0)
  await page.keyboard.press('PageDown')
  assert.ok((await top()) > turned)

  await page.getByRole('link', { name: 'Back to the list' }).click()
  await page.getByRole('link', { name: 'Back to the library' }).click()
  await page
    .getByRole('link', { name: /^Evening/ })
    .getByText('1 score · 1 song', { exact: true })
    .waitFor()
  assert.deepEqual(errors, [])
})

test('in the full screen a song has the whole width of the screen in larger words', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  const drawn = () =>
    sheet(page).evaluate((page) => {
      const words = page.querySelector('.words')
      return {
        width: page.getBoundingClientRect().width,
        size: words ? Number.parseFloat(getComputedStyle(words).fontSize) : 0,
      }
    })
  const before = await drawn()
  await button(page, 'Full screen').click()
  const read = await drawn()
  assert.equal(before.width, 1100)
  assert.ok(read.width > 1240, `${read.width}`)
  assert.ok(read.size > before.size * 1.1, `${before.size} to ${read.size}`)
  await page.keyboard.press('Escape')
  assert.deepEqual(await drawn(), before)
  assert.deepEqual(errors, [])
})

test('a link that holds a song opens it to be read and moved, and to be edited once it is kept', async () => {
  const { page, errors } = await openApp()
  await page
    .context()
    .grantPermissions(clipboardPermissions, { origin: address })
  await paste(page)
  await button(page, 'Options').click()
  await button(page, 'Share a link').click()
  await page.getByText(/^Link copied: /).waitFor()
  const link = await page.evaluate(() => navigator.clipboard.readText())

  const { page: friend, errors: theirs } = await openApp()
  await friend.goto(link)
  await friend.getByText('From a link. Not saved here.').waitFor()
  assert.deepEqual(await shapes(friend), ['F', 'G', 'Em', 'G/B'])
  assert.equal(await button(friend, 'Edit').count(), 0)
  await friend.keyboard.press('e')
  await friend.getByText('Viewing. Keep the song to edit.').waitFor()
  await sheet(friend)
    .locator('section .chord')
    .first()
    .click({ button: 'right' })
  await friend.getByRole('menuitem', { name: 'Shape' }).waitFor()
  assert.equal(await friend.getByRole('menuitem').count(), 2)
  await friend.keyboard.press('Escape')
  await button(friend, 'Up a semitone').click()
  await button(friend, 'Keep in my library').click()
  await button(friend, 'Edit').waitFor()
  assert.deepEqual((await chords(friend)).slice(2, 5), ['Ab', 'Fm', 'Gb'])
  await toLibrary(friend)
  await row(friend, 'Paper Kites').getByText('Song by The Attic').waitFor()
  assert.deepEqual([...errors, ...theirs], [])
})

// Does what gives a file to save, and gives its name and what is in it.
async function saved(
  page: Page,
  save: () => Promise<void>,
): Promise<{ name: string; text: string }> {
  const [download] = await Promise.all([page.waitForEvent('download'), save()])
  return {
    name: download.suggestedFilename(),
    text: await readFile(await download.path(), 'utf8'),
  }
}

function openFile(page: Page, name: string, buffer: Buffer): Promise<void> {
  return page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
}

test('a song is saved as a file of its own and as ChordPro from its row, and either opens again as a second song', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  const all = await chords(page)
  await toLibrary(page)
  const more = page.getByRole('button', { name: 'More for Paper Kites' })
  const choose = (item: string) =>
    saved(page, async () => {
      await more.click()
      await page.getByRole('menuitem', { name: item }).click()
    })
  const copy = await choose('Save a copy')
  assert.equal(copy.name, 'Paper Kites.gakufu')
  const chordPro = await choose('Export ChordPro')
  assert.equal(chordPro.name, 'Paper Kites.cho')
  assert.match(chordPro.text, /^\{title: Paper Kites\}\n\{artist: The Attic\}/)
  assert.match(chordPro.text, /\[G\]Paper kites \[Em\]above the lane/)

  for (const { name, text } of [copy, chordPro]) {
    await openFile(page, name, Buffer.from(text))
    await sheet(page).waitFor()
    assert.deepEqual(await chords(page), all, name)
    assert.equal(await facts(page), 'Capo 2 · = 96', name)
    await toLibrary(page)
  }
  assert.equal(await row(page, 'Paper Kites').count(), 3)
  assert.deepEqual(errors, [])
})

test('“Choose files” takes words with chords from an older program and names them after the file, and a tab with words, and refuses a tab alone and what is no text', async () => {
  const { page, errors } = await openApp()
  await openFile(
    page,
    'Café.txt',
    Buffer.from('[Verse]\nG       Em\nUn café noir\n', 'latin1'),
  )
  await sheet(page).locator('.words').getByText('café').waitFor()
  assert.equal(await page.title(), 'Café · Gakufu')
  await toLibrary(page)
  const riff = 'e|---0---|\nB|---1---|\nG|---0---|\n'
  await openFile(
    page,
    'Kites.cho',
    Buffer.from(
      `{title: Kites}\n{sot}\n${riff}{eot}\n\n{sov}\nPaper kites\n{eov}\n`,
    ),
  )
  await sheet(page).locator('.words').getByText('Paper kites').waitFor()
  await toLibrary(page)

  for (const [name, bytes, why] of [
    [
      'riff.txt',
      Buffer.from(riff),
      'It is a tab with no words. Paste it in “Paste a tab”.',
    ],
    [
      'picture.gif',
      Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00]),
      'It is not a Gakufu, MusicXML, MuseScore, MIDI, or ChordPro file.',
    ],
  ] as const) {
    await openFile(page, name, bytes)
    await page.getByText(`${name} could not be opened. ${why}`).waitFor()
  }
  assert.deepEqual(errors, [])
})

test('select all in a song takes its words, which are its writer’s own, and none of the bars', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  await page.keyboard.press('Control+a')
  const all = await page.evaluate(() => getSelection()?.toString() ?? '')
  assert.match(all, /^Paper Kites/)
  assert.match(all, /garden chair/)
  assert.doesNotMatch(all, /Options|Back to the library/)
  assert.deepEqual(errors, [])
})

test('on paper a song has no control, black letters on white, and as many columns as chosen, with no section broken between them', async () => {
  const { page, errors } = await openApp()
  await paste(page, LONG)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('two columns')
  await page.keyboard.press('Enter')
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' })
  const printed = await sheet(page).evaluate((page) => {
    const sections = [...page.querySelectorAll('section')]
    return {
      controls: [
        ...document.querySelectorAll('.bar, .popover, input, a'),
      ].filter((control) => control.checkVisibility()).length,
      ink: getComputedStyle(page).color,
      chord: getComputedStyle(page.querySelector('section .chord') ?? page)
        .color,
      columns: new Set(
        sections.map((section) =>
          Math.round(section.getBoundingClientRect().left),
        ),
      ).size,
      broken: sections.filter((section) => section.getClientRects().length > 1)
        .length,
    }
  })
  assert.deepEqual(printed, {
    controls: 0,
    ink: 'rgb(0, 0, 0)',
    chord: 'rgb(0, 0, 0)',
    columns: 2,
    broken: 0,
  })
  assert.deepEqual(errors, [])
})

test('in a song the key that saves says that it is saved and saves no copy, and Ctrl with F opens Find', async () => {
  const { page, errors } = await openApp()
  await paste(page)
  let copies = 0
  page.on('download', () => copies++)
  await page.keyboard.press('Control+s')
  await page
    .getByRole('status')
    .getByText('Saved. Every change is kept as you make it.')
    .waitFor()
  assert.equal(copies, 0)
  await page.keyboard.press('Control+f')
  await page.locator('.find-line').waitFor()
  assert.deepEqual(errors, [])
})
