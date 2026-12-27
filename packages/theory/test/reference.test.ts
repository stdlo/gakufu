// Chord names and recorder fingerings against music21 and the published
// chart. fixtures/expected/README.md says how their answers were made.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  newScore,
  parsePitchClass,
  pitchAtStaffLine,
  pitchFromMidi,
  type KeySignature,
  type Pitch,
} from '@gakufu/core'
import {
  nameChords,
  parseChord,
  pitchClassName,
  recorderNote,
  type Fingering,
  type RecorderSize,
} from '../src/index.ts'

const C_MAJOR: KeySignature = { fifths: 0, mode: 'major' }

function expected(name: string) {
  const file = new URL(
    `../../../fixtures/expected/${name}.json`,
    import.meta.url,
  )
  return JSON.parse(readFileSync(file, 'utf8'))
}

function pitch(text: string): Pitch {
  const parsed = parsePitchClass(text)
  assert.ok(parsed)
  return { ...parsed.pitch, octave: Number(text.slice(parsed.length)) }
}

// How music21's kinds of chord are written here.
const SUFFIXES: Record<string, string> = {
  major: '',
  minor: 'm',
  augmented: 'aug',
  diminished: 'dim',
  'dominant-seventh': '7',
  'major-seventh': 'maj7',
  'minor-seventh': 'm7',
  'minor-major-seventh': 'm(maj7)',
  'half-diminished-seventh': 'm7b5',
  'diminished-seventh': 'dim7',
  'augmented-seventh': 'aug7',
  'augmented-major-seventh': 'maj7#5',
  'seventh-flat-five': '7b5',
}

test("every inversion of every triad and seventh chord has music21's name among its names", () => {
  const notFirst = new Map<string, number>()
  for (const [notes, name] of Object.entries<string>(expected('chord-names'))) {
    const [root = '', kind = ''] = name.split(' ')
    const pitches = notes.split(' ').map(pitch)
    const [low] = pitches
    assert.ok(low)
    const bass = pitchClassName(low)
    const chord = root + SUFFIXES[kind]
    const wanted = bass === root ? chord : `${chord}/${bass}`
    const names = nameChords(pitches).map((one) => one.name)
    assert.ok(names.includes(wanted), `${notes} is ${wanted}, not ${names}`)
    if (names[0] !== wanted) notFirst.set(kind, (notFirst.get(kind) ?? 0) + 1)
  }
  assert.deepEqual(Object.fromEntries(notFirst), {
    // C Eb G Bb over its Eb is an Eb6 over its own root, and named so first;
    // so with C Eb Gb Bb, an Ebm6.
    'minor-seventh': 17,
    'half-diminished-seventh': 17,
    // Chords of even steps with a note that takes three sharps or flats when
    // it is spelled from another root, which no name here can say.
    augmented: 6,
    'diminished-seventh': 9,
  })
})

test('every chord symbol means the notes music21 reads in it', () => {
  for (const [symbol, notes] of Object.entries<string>(
    expected('chord-symbols'),
  )) {
    const tones = parseChord(symbol)?.tones.map(pitchClassName)
    const reference = notes.split(' ')
    // A thirteenth is played without its eleventh, the sixth note up.
    if (symbol.includes('13')) reference.splice(5, 1)
    assert.deepEqual(tones, reference, symbol)
  }
})

function marks({ thumb, holes, bellClosed }: Fingering): string {
  const mark = { closed: 'x', open: 'o', half: '/' }
  const covered = [thumb, ...holes].map((hole) => mark[hole]).join('')
  return bellClosed ? `${covered} end closed` : covered
}

test('every fingering is the one the published chart has for that sounding note', () => {
  const chart: Record<RecorderSize, string[]> = expected('recorder')
  for (const [size, lowest] of [
    ['soprano', 72],
    ['alto', 65],
  ] as const) {
    // Two octaves and a tone, as far as the chart gives a usual range.
    const shown = Array.from({ length: 27 }, (_, above) => lowest + above).map(
      (midi) =>
        recorderNote(pitchFromMidi(midi, C_MAJOR), {
          size,
          system: 'baroque',
        }).fingerings.map((fingering) => `${midi} ${marks(fingering)}`),
    )
    const highest = lowest + 26
    assert.deepEqual(
      shown.flat(),
      chart[size].filter((row) => parseInt(row) <= highest),
    )
  }
})

test('C on the first ledger line below a recorder staff is fingered with every hole closed', () => {
  const score = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'recorder',
    key: C_MAJOR,
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const clef = score.parts[0]?.staves[0]?.measures[0]?.clef
  assert.ok(clef)
  // The bottom line is 8 half spaces below the top one, and the ledger line
  // 2 more.
  const written = pitchAtStaffLine(clef, 10, C_MAJOR)
  const { fingerings } = recorderNote(written, {
    size: 'soprano',
    system: 'baroque',
  })
  assert.deepEqual(fingerings.map(marks), ['xxxxxxxx'])
})
