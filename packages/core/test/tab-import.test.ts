import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  durationTicks,
  guitarStudy,
  holdsTab,
  importGuitarText,
  midiNumber,
  scoreFromFile,
  scoreToFile,
  TabError,
  TICKS_PER_QUARTER,
  unevenMeasures,
  type Event,
  type Score,
} from '../src/index.ts'

const CHORD_NAMES = ['A', 'Am', 'C', 'C/G', 'D', 'E', 'Em', 'F', 'F#m7', 'G']

function read(text: string) {
  return importGuitarText(text, 'score', (name) =>
    CHORD_NAMES.includes(name) ? [] : undefined,
  )
}

type Played = {
  start: number
  length: number
  places: string[]
  chord: string | undefined
}

function eventsOf(score: Score): Event[] {
  const measures = score.parts[0]?.staves[0]?.measures ?? []
  return measures.flatMap(({ voices }) => voices[0]?.events ?? [])
}

// The notes of a score, with tied ones as one, in sixteenths from its start.
function playedIn(score: Score): Played[] {
  const played: Played[] = []
  let at = 0
  let isHeld = false
  for (const { duration, notes, chordSymbol } of eventsOf(score)) {
    const length = durationTicks(duration) / (TICKS_PER_QUARTER / 4)
    const last = played.at(-1)
    if (isHeld && last) last.length += length
    else if (notes.length > 0) {
      const places = notes.map(({ string, fret }) => `${string}/${fret}`)
      played.push({
        start: at,
        length,
        places: places.toSorted(),
        chord: chordSymbol,
      })
    }
    isHeld = notes.some(({ tieToNext }) => tieToNext)
    at += length
  }
  return played
}

// Each note as "start string/fret length", in sixteenths.
function written(text: string): string[] {
  return playedIn(read(text).score).map(
    ({ start, places, length }) => `${start} ${places.join('+')} ${length}`,
  )
}

function reported(text: string): string[] {
  return read(text).report.items.map(
    ({ what, outcome, count, firstMeasure }) =>
      `${what}: ${outcome} ${count} in ${firstMeasure + 1}`,
  )
}

// The tabs below are of tunes in the public domain or were made up here.

// Every measure is a dash and then sixteen columns.
const ODE = String.raw`
Ode to Joy - Beethoven

[Theme]
e|-0---0---1---3---|-3---1---0-------|-------------0---|-0---------------|
B|-----------------|-------------3---|-1---1---3-------|-------3-3-------|
G|-----------------|-----------------|-----------------|-----------------|
D|-----------------|-----------------|-----------------|-----------------|
A|-----------------|-----------------|-----------------|-----------------|
E|-----------------|-----------------|-----------------|-----------------|
`
const ODE_NOTES = [
  '0 1/0 4',
  '4 1/0 4',
  '8 1/1 4',
  '12 1/3 4',
  '16 1/3 4',
  '20 1/1 4',
  '24 1/0 4',
  '28 2/3 4',
  '32 2/1 4',
  '36 2/1 4',
  '40 2/3 4',
  '44 1/0 4',
  '48 1/0 6',
  '54 2/3 2',
  '56 2/3 8',
]

// Twelve columns a measure, with a dash at either end.
const GREENSLEEVES = String.raw`
Greensleeves
Time: 6/8

e|--------------|-------0--1---|--------------|--------------|
B|--------------|-1---3-----5--|-3---0-----0--|-1------------|
G|-----------2--|--------------|-------0--2---|-----2-2---2--|
D|--------------|--------------|--------------|----------6---|
A|--------------|--------------|--------------|--------------|
E|--------------|--------------|--------------|--------------|
`
const GREENSLEEVES_NOTES = [
  '10 3/2 2',
  '12 2/1 4',
  '16 2/3 2',
  '18 1/0 3',
  '21 1/1 1',
  '22 2/5 2',
  '24 2/3 4',
  '28 2/0 2',
  '30 3/0 3',
  '33 3/2 1',
  '34 2/0 2',
  '36 2/1 4',
  '40 3/2 2',
  '42 3/2 3',
  '45 4/6 1',
  '46 3/2 2',
]

// Spaced by hand, with a letter over every note for how long it lasts.
const AMAZING_GRACE = String.raw`
Amazing Grace
3/4

   H    E S S    H  Q    H  Q    H.
e|-------------|-------|-------|----|
B|------0------|-0-----|-------|----|
G|-0------2-0--|----2--|-0-----|----|
D|-------------|-------|----2--|-0--|
A|-------------|-------|-------|----|
E|-------------|-------|-------|----|
`
const AMAZING_GRACE_NOTES = [
  '0 3/0 8',
  '8 2/0 2',
  '10 3/2 1',
  '11 3/0 1',
  '12 2/0 8',
  '20 3/2 4',
  '24 3/0 8',
  '32 4/2 4',
  '36 4/0 12',
]

// Eighth notes three columns apart, with no names and no bar lines.
const SCALE = String.raw`
A scale of D
Drop D tuning

------------------------
------------------------
------------------------
---------------------0--
------------0--2--4-----
0--2--4--5--------------

------------------------
------------------------
------------0--2--------
0--2--4--5--------------
------------------------
------------------------
`
const SCALE_NOTES = [
  '0 6/0 2',
  '2 6/2 2',
  '4 6/4 2',
  '6 6/5 2',
  '8 5/0 2',
  '10 5/2 2',
  '12 5/4 2',
  '14 4/0 2',
  '16 4/0 2',
  '18 4/2 2',
  '20 4/4 2',
  '22 4/5 2',
  '24 3/0 2',
  '26 3/2 6',
]

// Thirty-two columns a measure, with chord names and frets of two digits.
const CHORDS = String.raw`
Four chords and a turn
Capo 2

  Am              C/G              F#m7
e|0-------0-------0-------0-------|10--12--10--8-------------------|
B|1-------1-------1-------1-------|--------------------------------|
G|2-------2-------0-------0-------|--------------------------------|
D|2-------2-------2-------2-------|--------------------------------|
A|0-------0-------3-------3-------|--------------------------------|
E|----------------3-------3-------|--------------------------------|
`
const CHORDS_NOTES = [
  '0 1/0+2/1+3/2+4/2+5/0 4',
  '4 1/0+2/1+3/2+4/2+5/0 4',
  '8 1/0+2/1+3/0+4/2+5/3+6/3 4',
  '12 1/0+2/1+3/0+4/2+5/3+6/3 4',
  '16 1/10 2',
  '18 1/12 2',
  '20 1/10 2',
  '22 1/8 10',
]

// As wide as its notes need: quarters and eighths, padded by a dash.
const WALK = String.raw`
G|-------------|-----------------|
D|-------------|-------5---------|
A|----2--3--5--|---2-3---3-2-----|
E|-3-----------|-3-----------3-0-|
`
const WALK_NOTES = [
  '0 4/3 4',
  '4 3/2 4',
  '8 3/3 4',
  '12 3/5 4',
  '16 4/3 2',
  '18 3/2 2',
  '20 3/3 2',
  '22 2/5 2',
  '24 3/3 2',
  '26 3/2 2',
  '28 4/3 2',
  '30 4/0 2',
]

const TABS = { ODE, GREENSLEEVES, AMAZING_GRACE, SCALE, CHORDS, WALK }

describe('a tab becomes the notes its author meant', () => {
  test('sixteen columns a measure, after a dash', () => {
    assert.deepEqual(written(ODE), ODE_NOTES)
  })

  test('six-eight from the text, and rests only before a first note', () => {
    assert.deepEqual(written(GREENSLEEVES), GREENSLEEVES_NOTES)
  })

  test('the letters over the frets, whatever the spacing', () => {
    assert.deepEqual(written(AMAZING_GRACE), AMAZING_GRACE_NOTES)
  })

  test('rows without bar lines, cut into measures', () => {
    assert.deepEqual(written(SCALE), SCALE_NOTES)
  })

  test('thirty-two columns, chords, and frets of two digits', () => {
    assert.deepEqual(written(CHORDS), CHORDS_NOTES)
  })

  test('measures as wide as what is in them', () => {
    assert.deepEqual(written(WALK), WALK_NOTES)
  })
})

// The digits of a tab's strings, string by string from the top, as frets.
// None of the tabs here has two frets with no dash between them.
function fretsInText(text: string): string[][] {
  const strings = text.split('\n').filter((line) => line.includes('----'))
  const size = text === WALK ? 4 : 6
  return Array.from({ length: size }, (_, string) =>
    strings
      .filter((_line, index) => index % size === string)
      .flatMap((line) => line.match(/\d+/g) ?? []),
  )
}

test('every fret in the text is in the score once, on its string, in order', () => {
  for (const [name, text] of Object.entries(TABS)) {
    const places = playedIn(read(text).score).flatMap((note) => note.places)
    const inScore = fretsInText(text).map((_, index) =>
      places
        .filter((place) => place.startsWith(`${index + 1}/`))
        .map((place) => place.slice(2)),
    )
    assert.deepEqual(inScore, fretsInText(text), name)
  }
})

test('every measure is full, and the score opens again from a file', () => {
  for (const [name, text] of Object.entries(TABS)) {
    const { score } = read(text)
    assert.deepEqual(unevenMeasures(score), [], name)
    assert.deepEqual(scoreFromFile(scoreToFile(score), 'score'), score, name)
  }
})

// A guitar part as a tab with a column for each sixteenth.
function printTab(score: Score): string {
  const rows = Array.from({ length: 6 }, () => '')
  let at = 0
  for (const { duration, notes } of eventsOf(score)) {
    const length = durationTicks(duration) / (TICKS_PER_QUARTER / 4)
    if (at % 16 === 0) rows.forEach((row, i) => (rows[i] = `${row}|`))
    rows.forEach((row, i) => {
      const fret = notes.find(({ string }) => string === i + 1)?.fret ?? ''
      rows[i] = row + `${fret}`.padEnd(length, '-')
    })
    at += length
  }
  return rows.map((row) => `${row}|`).join('\n')
}

test('the sample guitar score printed as a tab reads back the same', () => {
  const study = guitarStudy()
  const { score } = read(printTab(study))
  assert.deepEqual(
    eventsOf(score).map(({ duration, notes }) => ({ duration, notes })),
    eventsOf(study).map(({ duration, notes }) => ({ duration, notes })),
  )
  assert.deepEqual(score.parts[0]?.tuning, study.parts[0]?.tuning)
})

const STRINGS = ['e', 'B', 'G', 'D', 'A', 'E']

// A tab of one measure or more on the top strings, with the rest empty.
function rows(...top: string[]): string {
  const width = Math.max(...top.map((row) => row.length))
  return STRINGS.map((name, index) => {
    return `${name}|${(top[index] ?? '').padEnd(width, '-')}|`
  }).join('\n')
}

describe('what the text says around the music', () => {
  test('a title, a tuning, a capo, and a time signature', () => {
    const ode = read(ODE).score
    assert.equal(ode.title, 'Ode to Joy - Beethoven')
    assert.equal(ode.parts[0]?.showTab, true)
    assert.equal(ode.parts[0]?.capo, undefined)

    const scale = read(SCALE).score
    assert.deepEqual(scale.parts[0]?.tuning, [38, 45, 50, 55, 59, 64])
    assert.deepEqual(scale.measures[0]?.key, { fifths: 2, mode: 'major' })

    const chords = read(CHORDS).score
    assert.equal(chords.parts[0]?.capo, 2)
    // An open A string under a capo at the second fret sounds B.
    const lowest = eventsOf(chords)[0]?.notes[0]
    assert.equal(lowest && midiNumber(lowest), 47)

    assert.equal(read(WALK).score.title, '')
    assert.deepEqual(read(GREENSLEEVES).score.measures[0]?.time, {
      beats: 6,
      beatType: 8,
    })
  })

  test('tunings in words, in letters, and in the names of the strings', () => {
    const tuningOf = (text: string) => read(text).score.parts[0]?.tuning
    const tab = rows('0---1---3---0---')
    assert.deepEqual(
      tuningOf(`Tuning: D A D G A D\n\n${tab}`),
      [38, 45, 50, 55, 57, 62],
    )
    assert.deepEqual(
      tuningOf(`Tuning: Eb Ab Db Gb Bb Eb\n\n${tab}`),
      [39, 44, 49, 54, 58, 63],
    )
    assert.deepEqual(
      tuningOf(`Tune down half a step\n\n${tab}`),
      [39, 44, 49, 54, 58, 63],
    )
    assert.deepEqual(
      tuningOf(tab.replace('E|', 'D|')),
      [38, 45, 50, 55, 59, 64],
    )
    assert.deepEqual(tuningOf(WALK), [28, 33, 38, 43])
  })

  test('a line of the names of the strings is the tuning, and no chord of the tab under it', () => {
    const tab = rows('0---1---3---0---')
    for (const [line, tuning] of [
      ['E A D G B E', [40, 45, 50, 55, 59, 64]],
      ['Eb Ab Db Gb Bb Eb', [39, 44, 49, 54, 58, 63]],
      ['Tune to D A D G B E', [38, 45, 50, 55, 59, 64]],
      ['Tune down half step: Eb Ab Db Gb Bb Eb', [39, 44, 49, 54, 58, 63]],
    ] as const) {
      const { score } = read(`${line}\n\n${tab}`)
      assert.deepEqual(score.parts[0]?.tuning, tuning, line)
      assert.deepEqual(
        playedIn(score).flatMap(({ chord }) => chord ?? []),
        [],
        line,
      )
    }
  })

  test('chord names over the frets become chord symbols, and words do not', () => {
    assert.deepEqual(
      playedIn(read(CHORDS).score).map(({ chord }) => chord),
      [
        'Am',
        undefined,
        'C/G',
        undefined,
        'F#m7',
        undefined,
        undefined,
        undefined,
      ],
    )
    const words = `A man\n${rows('0---1---3---0---')}`
    assert.equal(playedIn(read(words).score)[0]?.chord, undefined)
  })

  test('the name of a section is no title, however it is written', () => {
    for (const name of ['Instrumental:', '(Chorus)', 'Hook', 'VERSE II']) {
      const text = `${name}\n${rows('0---1---3---0---')}`
      assert.equal(read(text).score.title, '', name)
    }
  })

  test('letters give the time signature when the text does not', () => {
    const { score } = read(AMAZING_GRACE.replace('3/4', ''))
    assert.deepEqual(score.measures[0]?.time, { beats: 3, beatType: 4 })
    assert.deepEqual(
      playedIn(score).map(({ length }) => length),
      [8, 2, 1, 1, 8, 4, 8, 4, 12],
    )
  })
})

describe('frets that are hard to tell apart', () => {
  test('a digit under the second digit of a fret is struck with it', () => {
    assert.deepEqual(written(rows('10--------------', '-9------12------')), [
      '0 1/10+2/9 8',
      '8 2/12 8',
    ])
  })

  test('digits that make no fret together are a fret each', () => {
    assert.deepEqual(written(rows('35--------------', '12--------------')), [
      '0 1/3+2/1 1',
      '1 1/5+2/2 15',
    ])
  })

  test('two notes never share a place, however close they are', () => {
    const run = rows('0-1-2-3-4-5-6-7-8-9-8-7-6-5-4-3-2-1-0---')
    assert.deepEqual(
      playedIn(read(run).score).map(({ places }) => places[0]),
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map(
        (fret) => `1/${fret}`,
      ),
    )
    assert.deepEqual(unevenMeasures(read(run).score), [])
  })
})

describe('the report', () => {
  test('says first that the rhythm is a guess, then what was assumed', () => {
    assert.deepEqual(reported(ODE), [
      'Rhythm: a guess from how the tab is spaced: changed 15 in 1',
      'Time signature: the text gives none, so 4/4: changed 1 in 1',
      'Key signature: a tab has none, so the best fit for the notes: changed 1 in 1',
      'Section name “Theme”: dropped 1 in 1',
    ])
  })

  test('does not call a rhythm written in letters a guess', () => {
    assert.deepEqual(reported(AMAZING_GRACE), [
      'Key signature: a tab has none, so the best fit for the notes: changed 1 in 1',
    ])
  })

  test('counts each technique it leaves out', () => {
    const text = [
      String.raw`e|-5h7p5-7b9r7----|-x-<12>-(7)~~~--|`,
      String.raw`B|----------------|-5/7\5s7--------|`,
      'G|----------------|----------------|  x2',
      'D|----------------|----------------|',
      'A|----------------|----------------|',
      'E|----------------|----------------|',
      'words sung here',
    ].join('\n')
    const places = playedIn(read(text).score).flatMap((note) => note.places)
    assert.deepEqual(
      places.filter((place) => place.startsWith('1/')),
      ['1/5', '1/7', '1/5', '1/7', '1/12', '1/7'],
    )
    assert.deepEqual(reported(text).slice(3), [
      'Muted strings: dropped 1 in 2',
      'Harmonics, now the plain notes at their frets: dropped 1 in 2',
      'Parentheses around notes, which are now plain notes: dropped 1 in 2',
      'Vibrato: dropped 1 in 2',
      'Words after a string, such as “x2”: dropped 1 in 1',
      'Lines of words, such as lyrics and comments: dropped 1 in 2',
    ])
  })

  test('says that a tab of four strings is now a guitar part', () => {
    assert.ok(
      reported(WALK).includes(
        'Instrument: 4 strings, so a guitar part in that tuning: changed 1 in 1',
      ),
    )
  })

  test('repeat signs are told of and take no room in the measure', () => {
    const text = [
      'e|:-0---0---1---3---:|',
      'B|:-----------------:|',
      'G|-------------------|',
      'D|-------------------|',
      'A|-------------------|',
      'E|-------------------|',
    ].join('\n')
    assert.deepEqual(written(text), ODE_NOTES.slice(0, 4))
    assert.ok(reported(text).includes('Repeat signs: dropped 2 in 1'))
  })
})

// The notes of a tab's one string, each as its fret and how it is played, with
// tied pieces as one note.
function techniquesOn(row: string): string[] {
  const { score } = read(rows(row))
  const pieces = eventsOf(score).flatMap(({ notes }) => notes)
  const played: string[] = []
  let isHeld = false
  for (const { fret, legato, slideIn, slideOut, bend, tieToNext } of pieces) {
    const marks = [
      ...(slideIn ? [`in ${slideIn}`] : []),
      ...(bend?.before ? ['pre'] : []),
      ...(bend ? [`bend ${bend.by}`] : []),
      ...(bend?.released ? ['release'] : []),
      ...(legato ? [legato] : []),
      ...(slideOut ? [`out ${slideOut}`] : []),
    ]
    if (!isHeld) played.push(String(fret))
    played.push([played.pop() ?? '', ...marks].join(' '))
    isHeld = tieToNext === true
  }
  return played
}

describe('how a tab says its frets are played', () => {
  test('h, p, and a slide between two frets lead from the one to the other', () => {
    assert.deepEqual(techniquesOn('-5h7p5---5/7\\5s7-'), [
      '5 hammerOn',
      '7 pullOff',
      '5',
      '5 slide',
      '7 slide',
      '5 slide',
      '7',
    ])
    assert.deepEqual(techniquesOn('-5-h-7---5~~/7--'), [
      '5 hammerOn',
      '7',
      '5 slide',
      '7',
    ])
    // A finger that goes down is pulled off, whatever the tab calls it.
    assert.deepEqual(techniquesOn('-7h5------------'), ['7 pullOff', '5'])
  })

  test('a slide that touches one fret alone is into it or off it', () => {
    assert.deepEqual(techniquesOn('-/7---5\\----7--/9-'), [
      '7 in up',
      '5 out down',
      '7',
      '9 in up',
    ])
    assert.deepEqual(techniquesOn('\\7--5/-----------'), [
      '7 in down',
      '5 out up',
    ])
  })

  test('b bends to the fret after it, by the part of a tone after it, or by a whole tone, and r lets it back, with no notes of their own', () => {
    assert.deepEqual(techniquesOn('-7b9---7b8r7-7b-'), [
      '7 bend 2',
      '7 bend 1 release',
      '7 bend 2',
    ])
    assert.deepEqual(techniquesOn('-7b1/2--7b1/4---7b(9)r7p5--'), [
      '7 bend 1',
      '7 bend 0.5',
      '7 bend 2 release pullOff',
      '5',
    ])
    // A number too far off is a note, and so is one after a dash.
    assert.deepEqual(techniquesOn('-7b5---7b--9----'), [
      '7 bend 2',
      '5',
      '7 bend 2',
      '9',
    ])
  })

  test('frets that go together do so on each of their strings', () => {
    const { score } = read(rows('-5h7---', '-5/7---'))
    assert.deepEqual(
      eventsOf(score)
        .flatMap(({ notes }) => notes)
        .flatMap(({ string, legato }) => (legato ? [[string, legato]] : [])),
      [
        [2, 'slide'],
        [1, 'hammerOn'],
      ],
    )
  })

  test('what an open string, or a note between on another string, leaves no room for is told of', () => {
    assert.deepEqual(
      reported(rows('-0/3-0\\--0b2--h-', '')).filter((line) =>
        line.includes('dropped'),
      ),
      [
        'Slides: dropped 1 in 1',
        'Bends: dropped 1 in 1',
        'Hammer-ons: dropped 1 in 1',
        'Slides with no note after them on their string: dropped 1 in 1',
      ],
    )
    assert.ok(
      reported(rows('-5-h-7---', '---3-----')).includes(
        'Hammer-ons with no note after them on their string: dropped 1 in 1',
      ),
    )
  })
})

describe('messy text', () => {
  test('Windows line endings, trailing spaces, tab characters, and long dashes change nothing', () => {
    assert.deepEqual(written(ODE.replaceAll('\n', '  \r\n')), ODE_NOTES)
    const indented = ODE.replaceAll(/^(?=[eBGDAE]\|)/gm, '\t')
    assert.deepEqual(written(indented), ODE_NOTES)
    assert.deepEqual(written(ODE.replaceAll('-', '\u2013')), ODE_NOTES)
  })

  test('a blank line after every line changes nothing', () => {
    assert.deepEqual(written(ODE.replaceAll('\n', '\n\n')), ODE_NOTES)
  })

  test('strings of unequal length are filled up with dashes', () => {
    const ragged = ODE.replaceAll(/-+\|$/gm, '')
    assert.deepEqual(written(ragged).slice(0, 12), ODE_NOTES.slice(0, 12))
    assert.equal(written(ragged).length, ODE_NOTES.length)
  })

  test('a legend is not music', () => {
    const legend = [
      'h - hammer-on      p - pull-off',
      '/ - slide up       x - muted',
      '-------------------------------',
      '|  b - bend  |  ~ - vibrato   |',
      '-------------------------------',
    ].join('\n')
    assert.deepEqual(written(`${ODE}\n${legend}`), ODE_NOTES)
    assert.throws(() => read(legend), TabError)
  })

  test('strings that are numbered, or have the lowest on top, are in their places', () => {
    const numbered = [
      '1|-3---------------|',
      '2|-----------------|',
      '3|-----------------|',
      '4|-----------------|',
      '5|-----------------|',
      '6|---------0-------|',
    ]
    assert.deepEqual(written(numbered.join('\n')), ['0 1/3 8', '8 6/0 8'])
    const lowestOnTop = [
      'E|-3---------------|',
      'A|-----------------|',
      'D|-----------------|',
      'G|-----------------|',
      'B|-----------------|',
      'e|---------0-------|',
    ]
    assert.deepEqual(written(lowestOnTop.join('\n')), ['0 6/3 8', '8 1/0 8'])
  })

  test('rows of strings with no line between them are rows of their own', () => {
    const row = rows('0---1---3---0---')
    assert.equal(read(`${row}\n${row}`).score.measures.length, 2)
  })
})

// What the text is refused with.
function refusal(text: string): string {
  try {
    read(text)
  } catch (error) {
    if (error instanceof TabError) return error.message
    throw error
  }
  return 'It was read.'
}

describe('text that is no tab is refused in words', () => {
  test('nothing at all, and words', () => {
    assert.equal(refusal(' \n '), 'No text here. Paste a tab or a chord sheet.')
    assert.equal(
      refusal('Dear Sir'),
      'No chord names and no tab lines in this text.',
    )
  })

  test('a chord sheet is not refused', () => {
    assert.equal(
      refusal('[Verse]\nG          C      G\nAmazing grace, how sweet'),
      'It was read.',
    )
  })

  test('strings with nothing on them', () => {
    assert.equal(
      refusal(rows('----------------')),
      'The tab has no fret numbers, so there are no notes.',
    )
  })

  test('more than a tab can hold', () => {
    const dashes = '-'.repeat(100_000)
    assert.match(refusal(dashes), /^No chord names and no tab lines/)
    assert.match(
      refusal(Array(6).fill(dashes).join('\n')),
      /^The text is too long/,
    )
    assert.match(refusal(rows('0-'.repeat(1500))), /^A line of the tab is too/)
    assert.match(
      refusal(`${rows('0---')}\n\n`.repeat(1001)),
      /^The tab is too long: 1001 rows/,
    )
    const crowded = STRINGS.map(
      (name) => `${name}|${'0-'.repeat(70)}|0---|`,
    ).join('\n')
    assert.match(refusal(crowded), /^A measure of the tab has 70 notes/)
  })
})

test('a tab is told from other text, for a paste', () => {
  assert.equal(holdsTab(ODE), true)
  assert.equal(holdsTab('Dear Sir\n\n-----\n'), false)
  assert.equal(holdsTab('x'.repeat(600_000)), false)
})
