// Reading, playing, transposing, and tablature against what music21 and
// MuseScore make of the same files. fixtures/expected/README.md says how
// their answers were made.

import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, test } from 'node:test'
import {
  ACCIDENTAL_TEXT,
  durationTicks,
  eventStarts,
  importMusicXml,
  midiNumber,
  performScore,
  readMxl,
  tabPositions,
  TICKS_PER_QUARTER,
  transposeScore,
  transposeScoreBy,
  type Interval,
  type Note,
  type Score,
} from '../src/index.ts'

const FIXTURES = new URL('../../../fixtures/', import.meta.url)
const EXPECTED = new URL('expected/', FIXTURES)

type File = { name: string; url: URL }

function filesIn(folder: string): File[] {
  const parent = new URL(`${folder}/`, FIXTURES)
  return readdirSync(parent)
    .filter((file) => /\.(mxl|musicxml)$/.test(file))
    .map((file) => ({
      name: file.replace(/\.\w+$/, ''),
      url: new URL(file, parent),
    }))
}

const SCORES = filesIn('musicxml')
const FILES = [
  ...SCORES,
  ...filesIn('expected/suite'),
  ...filesIn('expected/scores'),
]

function read({ name, url }: File) {
  const file = readFileSync(url)
  const xml = url.pathname.endsWith('.mxl') ? readMxl(file) : file.toString()
  return importMusicXml(xml, name)
}

function expected(path: string) {
  return JSON.parse(readFileSync(new URL(path, EXPECTED), 'utf8'))
}

function noteName(note: Note): string {
  return note.step + ACCIDENTAL_TEXT[note.alter] + note.octave
}

// A length or a place in quarter notes, as "1", "1/2", or "4/3".
function quarters(ticks: number): string {
  let [a, b] = [ticks, TICKS_PER_QUARTER]
  while (b > 0) [a, b] = [b, a % b]
  const divisor = TICKS_PER_QUARTER / a
  return divisor === 1 ? String(ticks / a) : `${ticks / a}/${divisor}`
}

// Every note of each staff's measures: "START LENGTH PITCH MIDI".
function notesRead(score: Score): string[][][] {
  return score.parts
    .flatMap(({ staves }) => staves)
    .map(({ measures }) =>
      measures.map(({ voices }) =>
        voices.flatMap((voice) => {
          const starts = eventStarts(voice)
          return voice.events.flatMap((event, index) =>
            event.notes.map((note) =>
              [
                quarters(starts[index] ?? 0),
                quarters(durationTicks(event.duration)),
                noteName(note),
                midiNumber(note),
              ].join(' '),
            ),
          )
        }),
      ),
    )
}

// The notes the import leaves out of a file and says so in its report. The
// numbers here are the report's own counts.
const LEFT_OUT: Record<string, { what: string; notes: string[] }> = {
  'kralik-einleitung': {
    what: 'Notes in a third or later voice of a staff',
    notes: [
      'staff 0 measure 56: 3 1/2 A4 69',
      'staff 0 measure 56: 7/2 1/2 G#4 68',
      'staff 0 measure 58: 3 1/2 A3 57',
      'staff 0 measure 58: 7/2 1/2 G#3 56',
      'staff 0 measure 294: 0 1 D#5 75',
      'staff 0 measure 294: 0 1 F#5 78',
      'staff 0 measure 294: 2 2 E5 76',
      'staff 1 measure 85: 0 4 E2 40',
      'staff 1 measure 85: 1/2 3/2 B2 47',
      'staff 1 measure 87: 1/2 3/2 B3 59',
    ],
  },
  'quilter-prelude': {
    what: 'Notes in a third or later voice of a staff',
    notes: ['staff 0 measure 3: 0 1 G#5 80', 'staff 0 measure 3: 1 1 D#5 75'],
  },
  'zumsteeg-sehnsucht': {
    what: 'Cue notes',
    notes: [
      'staff 0 measure 14: 7/2 1/2 E4 64',
      'staff 0 measure 17: 1 1/2 B4 71',
    ],
  },
}

describe('every note is read with the pitch, spelling, start, and length music21 reads', () => {
  for (const file of FILES) {
    test(file.name, () => {
      const { score, report } = read(file)
      const staves = notesRead(score)
      const reference: string[][][] = expected(`reading/${file.name}.json`)
      assert.equal(staves.length, reference.length)
      const missing: string[] = []
      reference.forEach((measures, staff) => {
        assert.equal(staves[staff]?.length, measures.length)
        measures.forEach((notes, measure) => {
          const left = [...(staves[staff]?.[measure] ?? [])]
          for (const note of notes) {
            const index = left.indexOf(note)
            if (index >= 0) left.splice(index, 1)
            else missing.push(`staff ${staff} measure ${measure}: ${note}`)
          }
          const where = `only here: staff ${staff} measure ${measure}`
          assert.deepEqual(left, [], where)
        })
      })
      const leftOut = LEFT_OUT[file.name]
      assert.deepEqual(missing, leftOut?.notes ?? [])
      if (leftOut) {
        const { what, notes } = leftOut
        const item = report.items.find((one) => one.what === what)
        assert.equal(item?.count, notes.length)
      }
    })
  }
})

// Files whose playing differs from MuseScore's for a reason that
// fixtures/expected/README.md gives.
const PLAYED_OTHERWISE = [
  'brahms-scheiden-und-meiden',
  'kralik-einleitung',
  'puget-adieu-cousine',
  'quilter-prelude',
  'zumsteeg-sehnsucht',
]

type Heard = { part: number; start: number; end: number; midi: number }

// One MIDI key can't sound twice at once, so in MuseScore's file a note ends
// where another voice of its part strikes it again, and a unison is one note
// as long as the longer of its two.
function asOnKeys(notes: Heard[]): Heard[] {
  const isSameKey = (a: Heard, b: Heard) =>
    a.part === b.part && a.midi === b.midi
  return notes
    .filter(
      (note, index) =>
        !notes.some(
          (other, i) =>
            isSameKey(note, other) &&
            Math.abs(other.start - note.start) < 0.001 &&
            (other.end > note.end || (other.end === note.end && i < index)),
        ),
    )
    .map((note) => {
      const struckAgain = notes
        .filter(
          (other) => isSameKey(note, other) && other.start > note.start + 0.001,
        )
        .map(({ start }) => start)
      return { ...note, end: Math.min(note.end, ...struckAgain) }
    })
}

describe('every note is played at the pitch, start, and length MuseScore plays it', () => {
  const played = FILES.filter(
    ({ name }) =>
      !PLAYED_OTHERWISE.includes(name) &&
      existsSync(new URL(`playing/${name}.json`, EXPECTED)),
  )
  for (const file of played) {
    test(file.name, () => {
      const { notes } = performScore(read(file).score)
      const heard = asOnKeys(
        notes.map(({ start, length, midi, source }) => ({
          part: source.part,
          start,
          end: start + length,
          midi,
        })),
      ).map(({ start, end, midi }) => [start, end - start, midi])
      const reference: number[][] = expected(`playing/${file.name}.json`).map(
        (note: string) => note.split(' ').map(Number),
      )
      const extra = heard.filter((note) => {
        // MuseScore's file counts time in 480ths of a quarter note.
        const index = reference.findIndex(
          ([start = NaN, length = NaN, midi]) =>
            midi === note[2] &&
            Math.abs(start - (note[0] ?? NaN)) < 0.006 &&
            Math.abs(length - (note[1] ?? NaN)) < 0.006,
        )
        if (index >= 0) reference.splice(index, 1)
        return index < 0
      })
      assert.deepEqual(
        { extra, missing: reference },
        { extra: [], missing: [] },
      )
    })
  }
})

const INTERVALS: Record<string, Interval> = {
  m2: { steps: 1, semitones: 1 },
  '-m2': { steps: -1, semitones: -1 },
  M2: { steps: 1, semitones: 2 },
  '-M2': { steps: -1, semitones: -2 },
  m3: { steps: 2, semitones: 3 },
  '-m3': { steps: -2, semitones: -3 },
  P4: { steps: 3, semitones: 5 },
  '-P4': { steps: -3, semitones: -5 },
  A4: { steps: 3, semitones: 6 },
  '-A4': { steps: -3, semitones: -6 },
}

type Moved = { key: number; notes: Record<string, string> }

// Each note of a score with its key signature, in the score's order.
function notesInKeys(score: Score): { key: number; note: Note }[] {
  return score.parts
    .flatMap(({ staves }) => staves)
    .flatMap(({ measures }) =>
      measures.flatMap(({ voices }, measure) =>
        voices
          .flatMap(({ events }) => events)
          .flatMap(({ notes }) =>
            notes.map((note) => ({
              key: score.measures[measure]?.key.fifths ?? NaN,
              note,
            })),
          ),
      ),
    )
}

// Notes music21 writes with three flats, which are read and written here as
// the note a step away that sounds the same.
const NO_TRIPLE_FLATS: Record<string, string> = {
  Bbbb2: 'Ab2',
  Bbbb3: 'Ab3',
  Bbbb4: 'Ab4',
  Bbbb5: 'Ab5',
  Bbbb6: 'Ab6',
  Ebbb6: 'Db6',
}

function assertMovedAs(
  before: Score,
  after: Score,
  // By key signature, each way music21 has of moving to the simplest key.
  references: Record<string, Moved[]>,
) {
  const moved = notesInKeys(after)
  notesInKeys(before).forEach(({ key, note }, index) => {
    const now = moved[index]
    assert.ok(now)
    const answers = (references[key] ?? []).map((reference) => {
      const name = reference.notes[noteName(note)] ?? 'unknown'
      return `${NO_TRIPLE_FLATS[name] ?? name} in ${reference.key}`
    })
    const answer = `${noteName(now.note)} in ${now.key}`
    const about = `${noteName(note)} in ${key}: ${answer}, not ${answers}`
    assert.ok(answers.includes(answer), about)
  })
}

describe('a transposed score has the key signatures and spellings music21 gives it', () => {
  const { intervals, semitones } = expected('transposing.json') as {
    intervals: Record<string, Record<string, Moved>>
    semitones: Record<string, Record<string, Moved[]>>
  }
  for (const file of SCORES) {
    test(`${file.name} by an interval`, () => {
      const { score } = read(file)
      for (const [name, interval] of Object.entries(INTERVALS)) {
        const references = Object.fromEntries(
          Object.entries(intervals[name] ?? {}).map(([key, one]) => [
            key,
            [one],
          ]),
        )
        assertMovedAs(score, transposeScore(score, interval), references)
      }
    })
    test(`${file.name} by semitones to the simplest key`, () => {
      const { score } = read(file)
      for (const [count, references] of Object.entries(semitones)) {
        assertMovedAs(score, transposeScoreBy(score, Number(count)), references)
      }
    })
  }
})

describe('each string and fret shown sounds the note it is shown for', () => {
  // music21's instrument.Guitar().stringPitches, from string 6 to string 1.
  const strings = [40, 45, 50, 55, 59, 64]
  for (const name of ['zumsteeg-sehnsucht', 'guitar-range']) {
    test(name, () => {
      const file = FILES.find((one) => one.name === name)
      assert.ok(file)
      const guitar = read(file).score.parts.find(
        ({ instrument }) => instrument === 'guitar',
      )
      assert.ok(guitar?.tuning)
      const events = guitar.staves.flatMap(({ measures }) =>
        measures.flatMap(({ voices }) => voices.flatMap((v) => v.events)),
      )
      assert.ok(events.length > 0)
      for (const { notes } of events) {
        const sounds: (number | undefined)[] = tabPositions(
          notes,
          guitar.tuning,
          guitar.capo,
        ).map(
          (place) => place && (strings[6 - place.string] ?? NaN) + place.fret,
        )
        assert.deepEqual(sounds, notes.map(midiNumber))
      }
    })
  }
})
