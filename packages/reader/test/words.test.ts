import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newScore, writeEvents, type Score } from '@gakufu/core'
import type { Layout } from '@gakufu/omr-client'
import { placeWords, type PageOfWords, type Word } from '../src/words.ts'

// Two measures of four quarters: C D E F, then a half note G tied to a
// quarter, and an A.
function song(): Score {
  const empty = newScore({
    id: 'song',
    title: 'song',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  const note = (
    step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A',
    base: 'quarter' | 'half' = 'quarter',
    tieToNext = false,
  ) => ({
    duration: { base, dots: 0 as const },
    notes: [
      { step, alter: 0 as const, octave: 5, ...(tieToNext && { tieToNext }) },
    ],
  })
  return writeEvents(
    empty,
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [
      note('C'),
      note('D'),
      note('E'),
      note('F'),
      note('G', 'half', true),
      note('G'),
      note('A'),
    ],
  ).score
}

// The song on one staff across a page, a bar line in its middle.
const STAFF = {
  left: 100,
  top: 400,
  right: 1100,
  bottom: 440,
  unit: 10,
  bar_lines: [600],
}
const LAYOUT: Layout = {
  pages: [
    {
      width: 1200,
      height: 1000,
      measures: [
        { measure: 0, left: 100, top: 370, right: 600, bottom: 470 },
        { measure: 1, left: 600, top: 370, right: 1100, bottom: 470 },
      ],
    },
  ],
}

function page(words: Word[] | undefined): PageOfWords {
  const at = (start: number, x: number) => ({
    part: 0,
    staff: 1,
    start,
    x,
    y: 420,
  })
  return {
    width: 1200,
    height: 1000,
    reading: {
      systems: [[STAFF]],
      measures: [
        {
          new_system: false,
          notes: [at(0, 200), at(1, 300), at(2, 400), at(3, 500)],
        },
        { new_system: false, notes: [at(0, 700), at(2, 850), at(3, 1000)] },
      ],
    },
    ...(words && { words }),
  }
}

function word(text: string, left: number, baseline: number, size = 20): Word {
  return { text, left, right: left + text.length * 10, baseline, size }
}

function events(score: Score, measure: number) {
  return score.parts[0]?.staves[0]?.measures[measure]?.voices[0]?.events ?? []
}

test('the words of a page go where they stand: title, composer, tempo, chord names over notes, and lyrics under them, a verse a line', () => {
  const { score, items } = placeWords(
    song(),
    [
      page([
        word('Morning Song', 480, 150, 40),
        word('A. Writer', 1005, 200),
        word('Andante', 100, 350),
        word('C', 195, 380),
        // Half way between two notes.
        word('F', 350, 380),
        word('G7', 845, 380),
        // A dynamic, which is not sung.
        word('mf', 200, 475),
        word('Hal', 185, 500),
        word('-', 245, 500),
        word('le', 290, 500),
        word('-', 345, 500),
        word('lu', 390, 500),
        word('-', 445, 500),
        word('jah', 485, 500),
        word('now', 685, 500),
        word('sing', 980, 500),
        // Three syllables under four notes.
        word('one two three', 190, 530),
        word('four', 680, 530),
        word('five', 980, 530),
      ]),
    ],
    LAYOUT,
  )
  assert.equal(score.title, 'Morning Song')
  assert.equal(score.composer, 'A. Writer')
  assert.deepEqual(
    score.measures.map((measure) => measure.tempoWords),
    ['Andante', undefined],
  )
  assert.deepEqual(
    [0, 1].map((measure) =>
      events(score, measure).map((event) => event.chordSymbol),
    ),
    [
      ['C', undefined, undefined, undefined],
      [undefined, 'G7', undefined],
    ],
  )
  assert.deepEqual(
    events(score, 0).map((event) => event.lyrics),
    [
      [{ verse: 1, text: 'Hal', hyphenAfter: true }],
      [{ verse: 1, text: 'le', hyphenAfter: true }],
      [{ verse: 1, text: 'lu', hyphenAfter: true }],
      [{ verse: 1, text: 'jah' }],
    ],
  )
  // The quarter a tie reaches is sung with the note before it.
  assert.deepEqual(
    events(score, 1).map((event) => event.lyrics),
    [
      [
        { verse: 1, text: 'now' },
        { verse: 2, text: 'four' },
      ],
      undefined,
      [
        { verse: 1, text: 'sing' },
        { verse: 2, text: 'five' },
      ],
    ],
  )
  assert.deepEqual(items, [
    {
      what: 'Lyrics in a measure with more or fewer syllables than notes',
      outcome: 'dropped',
      count: 1,
      firstMeasure: 0,
    },
    {
      what: 'Chord names that stand over no one note',
      outcome: 'dropped',
      count: 1,
      firstMeasure: 0,
    },
  ])
})

test('the title and the composer are taken from the first page with music, after a cover', () => {
  const cover: PageOfWords = {
    width: 1200,
    height: 1000,
    reading: { systems: [], measures: [] },
    words: [word('The Song Book', 400, 500, 60)],
  }
  const { score } = placeWords(
    song(),
    [
      cover,
      page([word('Morning Song', 480, 150, 40), word('A. Writer', 1005, 200)]),
    ],
    { pages: [{ width: 1200, height: 1000, measures: [] }, ...LAYOUT.pages] },
  )
  assert.equal(score.title, 'Morning Song')
  assert.equal(score.composer, 'A. Writer')
})

test('a title and a composer longer than a file holds are cut, and the report says so', () => {
  // Drawn narrow, so that the composer ends at the staff's right end.
  const long = (letter: string, baseline: number, size: number): Word => ({
    text: letter.repeat(1001),
    left: 300,
    right: 1095,
    baseline,
    size,
  })
  const { score, items } = placeWords(
    song(),
    [page([long('t', 150, 40), long('c', 200, 20)])],
    LAYOUT,
  )
  assert.equal(score.title, 't'.repeat(1000))
  assert.equal(score.composer, 'c'.repeat(1000))
  assert.deepEqual(items, [
    {
      what: 'A title or a composer’s name, cut: it was too long',
      outcome: 'changed',
      count: 1,
      firstMeasure: 0,
    },
  ])
})

test('pages with no words, as a photo’s or a scan’s, leave the score as it was read and say where lyrics can be had', () => {
  const read = song()
  const { score, items } = placeWords(read, [page(undefined)], LAYOUT)
  assert.deepEqual(score, read)
  assert.deepEqual(items, [
    {
      what: 'Lyrics, chord names, and the title: a scan has no words to read',
      outcome: 'dropped',
      count: 1,
      firstMeasure: 0,
    },
  ])
})
