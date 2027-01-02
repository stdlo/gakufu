// What the tests of the editor's modes share.

import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import {
  guitarStudy,
  newScore,
  scoreToFile,
  setGlissando,
  setGraceNotes,
  setOrnament,
  setTremolo,
  setTremoloToNext,
  type Event,
  type Score,
  type Step,
} from '@gakufu/core'
import type { Page } from 'playwright'
import { savedScore } from './savedScore.ts'

// The shapes over the neck, each as its button is named, with the one the
// hand holds and the one after it.
export function shapesOver(page: Page) {
  return page
    .getByRole('list', { name: 'Shapes' })
    .getByRole('listitem')
    .evaluateAll((items) => {
      const names = items.map(
        (item) => item.querySelector('.play')?.getAttribute('aria-label') ?? '',
      )
      return {
        names,
        present: names[items.findIndex((item) => item.ariaCurrent === 'true')],
        next: names[items.findIndex((item) => item.matches('.next'))],
      }
    })
}

// Waits for the music to be in one measure's shape with another marked as the
// next. Both are looked for at once, since the music goes on meanwhile.
export function playsThrough(
  page: Page,
  nth: number,
  next: string,
): Promise<void> {
  return page
    .locator(`.shapes:has(li:nth-child(${nth})[aria-current]) li.next`)
    .getByRole('button', { name: next })
    .waitFor()
}

// How many marks of each kind are on the neck.
export async function marksOnNeck(page: Page) {
  const count = (kind: string) =>
    page.locator(`.fretboard .mark${kind}`).count()
  return {
    now: await count('.now'),
    hand: await count('.hand'),
    next: await count('.next'),
    stays: await count('.stays'),
  }
}

export const AM = 'Go to Am, frets x 0 2 2 1 0'

export const C = 'Go to C, frets x 3 2 0 1 0'

export const G = 'Go to G, frets 3 x 0 0 0 3'

export const EM = 'Go to Em, frets 0 x 2 0 0 0'

// The study with a mark of each kind that plays more notes than are written,
// all in its first two measures.
export function markedStudy(): Score {
  const at = (measure: number, event: number) => ({
    part: 0,
    staff: 0,
    measure,
    voice: 0,
    event,
  })
  const pitch = { step: 'E', alter: 0, octave: 5 } as const
  let score = setGraceNotes(guitarStudy(), at(0, 0), { pitches: [pitch] })
  score = setGraceNotes(score, at(1, 0), { pitches: [pitch], slashed: true })
  score = setOrnament(score, [at(0, 1)], { kind: 'trill' })
  score = setTremolo(score, [at(0, 2)], 3)
  score = setTremoloToNext(score, at(0, 3), 2)
  return setGlissando(score, at(0, 5), 'straight')
}

// Opens a score from a file with its tablature shown.
export async function openWithTablature(
  page: Page,
  score: Score,
): Promise<void> {
  const parts = score.parts.map((part) => ({ ...part, showTab: true }))
  await page.locator('input[type=file]').setInputFiles({
    name: 'score.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile({ ...score, parts })),
  })
  await page.locator('.systems .vf-tabnote').first().waitFor()
}

// The mode's word and the colour of its block, and what marks the cursor
// on the page: the kinds of marks laid over the music, and the colour the
// first of a kind is drawn in.
export function modeShown(page: Page, mark: string, paint: string) {
  return page.evaluate(
    (read) => {
      const block = document.querySelector('.status .mode')
      const marks = [...document.querySelectorAll('.overlay > div')]
      const cursor = document.querySelector(`.music ${read.mark}`)
      if (!block || !cursor) throw new Error(`The page has no ${read.mark}`)
      return {
        word: block.textContent ?? '',
        block: getComputedStyle(block).backgroundColor,
        marks: [...new Set(marks.map(({ className }) => className))],
        cursor: getComputedStyle(cursor).getPropertyValue(read.paint),
      }
    },
    { mark, paint },
  )
}

// Where the music is on the screen, with the first tool of the top bar and the
// Fingering window, once whatever was to move has.
export function placesOnScreen(page: Page) {
  return page.evaluate(async () => {
    for (let frame = 0; frame < 3; frame += 1) {
      await new Promise(requestAnimationFrame)
    }
    const places = document.querySelectorAll(
      '.systems .system, .bar .play, .window',
    )
    return [...places].map((place) => {
      const { left, top } = place.getBoundingClientRect()
      return `${left.toFixed(1)} ${top.toFixed(1)}`
    })
  })
}

// A score of 332 measures.
export const LONG_SCORE = fileURLToPath(
  new URL(
    '../../../../fixtures/musicxml/kralik-einleitung.mxl',
    import.meta.url,
  ),
)

// Every way from viewing to editing, from mode to mode, and back.
export const THROUGH_THE_MODES: {
  press?: string
  click?: string | RegExp
  word: string
}[] = [
  { press: 'e', word: 'Edit' },
  { press: 'n', word: 'Notes' },
  { press: 'Escape', word: 'Edit' },
  { press: '#', word: 'Fingers' },
  { press: 'm', word: 'Measures' },
  { press: 'w', word: 'Words' },
  { press: 'Escape', word: 'Edit' },
  { press: 'q', word: 'Chords' },
  { press: 'Escape', word: 'Edit' },
  { press: 'Escape', word: 'View' },
  // The key of each mode, straight from viewing.
  { press: 'n', word: 'Notes' },
  { press: 'Escape', word: 'Edit' },
  { press: 'Escape', word: 'View' },
  { press: '#', word: 'Fingers' },
  { press: 'Escape', word: 'Edit' },
  { press: 'Escape', word: 'View' },
  { press: 'q', word: 'Chords' },
  { press: 'Escape', word: 'Edit' },
  { press: 'Escape', word: 'View' },
  { press: 'w', word: 'Words' },
  { press: 'Escape', word: 'Edit' },
  { press: 'Escape', word: 'View' },
  { press: 'm', word: 'Measures' },
  { press: 'Escape', word: 'Edit' },
  { press: 'Escape', word: 'View' },
  { click: 'Edit', word: 'Edit' },
  { click: 'Notes', word: 'Notes' },
  { press: 'Escape', word: 'Edit' },
  { click: /^Measure \d+$/, word: 'Measures' },
  { click: 'Words', word: 'Words' },
  // Edit, pressed while it is on, goes back to viewing.
  { click: 'Edit', word: 'View' },
]

// A tune in 3/4 to put words under: G, then A and B under a slur; A, G,
// and a G tied over the barline; the note it is tied to, a rest, and E; a
// long D. Eight of its notes start a sound.
export function tuneToSing(): Score {
  const note = (step: Step, more: Partial<Event> = {}): Event => ({
    duration: { base: 'quarter', dots: 0 },
    notes: [{ step, alter: 0, octave: 4 }],
    ...more,
  })
  const tied = note('G')
  const measures: Event[][] = [
    [note('G'), note('A', { slurStart: true }), note('B', { slurEnd: true })],
    [
      note('A'),
      note('G'),
      { ...tied, notes: tied.notes.map((g) => ({ ...g, tieToNext: true })) },
    ],
    [note('G'), { ...note('G'), notes: [] }, note('E')],
    [{ ...note('D'), duration: { base: 'half', dots: 1 } }],
  ]
  const score = newScore({
    id: 'sung',
    title: 'Sung',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 3, beatType: 4 },
    measures: measures.length,
  })
  return {
    ...score,
    parts: score.parts.map((part) => ({
      ...part,
      staves: part.staves.map((staff) => ({
        measures: staff.measures.map((measure, index) => ({
          ...measure,
          voices: [{ events: measures[index] ?? [] }],
        })),
      })),
    })),
  }
}

export async function openTuneToSing(page: Page): Promise<void> {
  await page.locator('input[type=file]').setInputFiles({
    name: 'sung.gakufu',
    mimeType: 'application/json',
    buffer: Buffer.from(scoreToFile(tuneToSing())),
  })
  await page.locator('.systems svg').first().waitFor()
  await page.keyboard.press('e')
}

// The first voice's words in a verse, a measure at a time: 'ly,' is a
// syllable, 'Ho-' one whose word goes on, and '.' a note or rest with none.
export async function wordsSaved(page: Page, verse = 1): Promise<string> {
  const score = await savedScore(page, 'Sung')
  return (score.parts[0]?.staves[0]?.measures ?? [])
    .map(({ voices }) =>
      (voices[0]?.events ?? [])
        .map(({ lyrics }) => {
          const lyric = lyrics?.find((found) => found.verse === verse)
          return lyric ? lyric.text + (lyric.hyphenAfter ? '-' : '') : '.'
        })
        .join(' '),
    )
    .join(' | ')
}

export const NO_WORDS = '. . . | . . . | . . . | .'

// Settles once the bars are fitted to a new width, which is in the frame after
// the one in which it is seen.
export function fitted(page: Page): Promise<void> {
  return page.evaluate(async () => {
    for (let frame = 0; frame < 3; frame += 1) {
      await new Promise(requestAnimationFrame)
    }
  })
}

// The words that are seen on the top bar, from left to right.
export function topWords(page: Page): Promise<string[]> {
  return page
    .locator(
      '.bar.top :not(.way-back) > :is(.icon + span, .issue-count > span)',
    )
    .evaluateAll((words) =>
      words
        .filter((word) => word.getBoundingClientRect().width > 1)
        .map((word) => word.firstChild?.textContent ?? ''),
    )
}

// The words the top bar can do without, the least needed first.
// Find is a field, which keeps its word while the bar has words at all.
export const LEAST_NEEDED = ['issues', 'Piano', 'Fingering', 'Edit', 'Find']

// How far the brightness of the editing bar's ground at its right edge is from
// that further in, from 0 to 255.
export async function edgeShade(page: Page): Promise<number> {
  const bar = await page.locator('.bar.edit').boundingBox()
  assert.ok(bar)
  const strip = await page.screenshot({
    clip: { x: bar.width - 200, y: bar.y + 1, width: 200, height: 2 },
  })
  return page.evaluate(async (png) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = new OffscreenCanvas(image.width, image.height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No canvas')
    context.drawImage(image, 0, 0)
    const bright = (x: number) => context.getImageData(x, 0, 1, 1).data[1] ?? 0
    return Math.abs(bright(image.width - 2) - bright(0))
  }, strip.toString('base64'))
}

declare global {
  interface Window {
    // How many frames the page asks for while the browser shows so many,
    // where a test counts them.
    framesAskedIn?: (frames: number) => Promise<number>
  }
}

// Fills the browser's storage, so that no score is stored in it any longer,
// and leaves a copy of a deleted score there, as a tab that still had it
// open does, with where its page stood.
export function leaveInFullStorage(page: Page, id: string): Promise<void> {
  return page.evaluate(
    (wanted) =>
      new Promise<void>((resolve) => {
        const { put } = IDBObjectStore.prototype
        const { commit } = IDBTransaction.prototype
        const refused = new Set<IDBTransaction>()
        IDBObjectStore.prototype.put = function (value, key) {
          if (this.name === 'scores') refused.add(this.transaction)
          return put.call(this, value, key)
        }
        IDBTransaction.prototype.commit = function () {
          if (refused.has(this)) this.abort()
          else commit.call(this)
        }
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const read = request.result
            .transaction('scores')
            .objectStore('scores')
            .get(wanted)
          read.onsuccess = () => {
            const { deleted: _, ...copy } = read.result
            localStorage.setItem(
              `gakufu.leaving.${wanted}`,
              JSON.stringify({ ...copy, updated: Date.now() }),
            )
            sessionStorage.setItem(
              'gakufu.places',
              JSON.stringify({ [wanted]: 3 }),
            )
            request.result.close()
            resolve()
          }
        }
      }),
    id,
  )
}

export const SAMPLES = ['Jingle Bells', 'Ode to Joy', 'Study in A minor']

// Deletes scores from their menus in the library.
export async function deleteScores(
  page: Page,
  titles: string[],
): Promise<void> {
  for (const title of titles) {
    await page.getByRole('button', { name: `More for ${title}` }).click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await page.getByText(`Deleted “${title}”.`).waitFor()
  }
}

// Takes a score out of the browser's storage for good, as if the library
// had never had it.
export function forget(page: Page, id: string): Promise<void> {
  return page.evaluate(
    (wanted) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('gakufu')
        request.onsuccess = () => {
          const stores = ['scores', 'listed']
          const transaction = request.result.transaction(stores, 'readwrite')
          for (const name of stores) {
            transaction.objectStore(name).delete(wanted)
          }
          transaction.oncomplete = () => resolve()
          transaction.onabort = () => reject(transaction.error)
        }
      }),
    id,
  )
}

// What each browser says of a record whose key is taken.
export const KEY_TAKEN = {
  chromium: 'Key already exists in the object store.',
  firefox:
    'A mutation operation in the transaction failed because a constraint was not satisfied.',
  webkit: 'Key already exists in the object store',
}

// A browser whose storage fails to read a score from `failReads()` on.
export function storageThatFails(): void {
  const transaction = IDBDatabase.prototype.transaction
  let isFailing = false
  IDBDatabase.prototype.transaction = function (names, ...rest) {
    if (isFailing && names === 'scores') {
      throw new DOMException('No store', 'UnknownError')
    }
    return transaction.call(this, names, ...rest)
  }
  Object.assign(window, {
    failReads: () => {
      isFailing = true
    },
  })
}
