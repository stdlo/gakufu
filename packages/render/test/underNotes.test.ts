import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  newScore,
  parsePitchClass,
  type Clef,
  type DurationBase,
  type Event,
  type Part,
  type Score,
} from '@gakufu/core'
import { staffRows } from '../src/rows.ts'
import { underNotes } from '../src/underNotes.ts'

// 'C4+E4' is a chord and '' a rest.
function event(base: DurationBase, names: string, isTied = false): Event {
  return {
    duration: { base, dots: 0 },
    notes: names
      .split('+')
      .filter(Boolean)
      .map((name) => {
        const parsed = parsePitchClass(name)
        assert.ok(parsed)
        return {
          ...parsed.pitch,
          octave: Number(name.slice(parsed.length)),
          ...(isTied && { tieToNext: true }),
        }
      }),
  }
}

// A piano score whose first staff has these voices in each measure, with
// both rows on.
function score(
  measures: Event[][][],
  change: Partial<Part> = {},
  clef: Clef = 'treble',
): Score {
  const empty = newScore({
    id: 'test',
    title: 'Test',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: measures.length,
  })
  const staff = {
    measures: measures.map((voices) => ({
      clef,
      voices: voices.map((events) => ({ events })),
    })),
  }
  return {
    ...empty,
    parts: empty.parts.map((part) => ({
      ...part,
      showFingerings: true,
      showNoteNames: true,
      ...change,
      staves: [staff, ...part.staves.slice(1)],
    })),
  }
}

const MARKS = { closed: 'x', open: 'o', half: '/' }

// What stands under each note of a measure: "E: xxxxxxoo", the thumb hole
// first.
function read(from: Score, measure = 0, staff = 0): string[] {
  return underNotes(from, { part: 0, staff }, measure).map(
    ({ names, fingering }) => {
      const holes =
        typeof fingering === 'object'
          ? [fingering.thumb, ...fingering.holes].map((h) => MARKS[h]).join('')
          : (fingering ?? 'nothing')
      return `${names.join(' ')}: ${holes}`
    },
  )
}

test('a part that is no recorder’s is fingered as a soprano reads its page', () => {
  const tune = score([[[event('half', 'E4'), event('half', 'Bb4')]]])
  assert.deepEqual(read(tune), ['E: xxxxxxoo', 'B♭: xxoxxooo'])
})

test('a part is fingered for its own recorder and fingering system', () => {
  const alto = { size: 'alto', system: 'baroque' } as const
  const german = { size: 'soprano', system: 'german' } as const
  const tune = [[[event('whole', 'F4')]]]
  assert.deepEqual(read(score(tune, { recorder: alto })), ['F: xxxxxxxx'])
  assert.deepEqual(read(score(tune, { recorder: german })), ['F: xxxxxooo'])
})

test('a chord has all its names, highest first, and its top note’s fingering', () => {
  const chord = score([[[event('whole', 'C4+G4+E4')]]])
  assert.deepEqual(read(chord), ['G E C: xxxxoooo'])
})

test('notes that two voices start together are read as one chord', () => {
  const voices = score([
    [
      [event('half', 'G4'), event('half', 'G4')],
      [event('quarter', 'E4'), event('quarter', 'F4'), event('half', 'G4')],
    ],
  ])
  assert.deepEqual(read(voices), [
    'G E: xxxxoooo',
    'G: xxxxoooo',
    'F: xxxxxoxx',
  ])
})

test('a rest has nothing under it', () => {
  const tune = score([[[event('half', ''), event('half', 'G4')]]])
  assert.deepEqual(read(tune), ['G: xxxxoooo'])
})

test('a note tied from the one before is named and not fingered again', () => {
  const tune = score([
    [[event('half', 'G4', true), event('half', 'G4', true)]],
    [[event('half', 'G4'), event('half', 'G4')]],
  ])
  assert.deepEqual(read(tune, 0), ['G: xxxxoooo', 'G: nothing'])
  assert.deepEqual(read(tune, 1), ['G: nothing', 'G: xxxxoooo'])
})

test('a note the recorder does not have is said to be off it', () => {
  const tune = score([[[event('whole', 'B3')]]])
  assert.deepEqual(read(tune), ['B: off the instrument'])
})

test('only the rows that are on say anything, and only under the first staff', () => {
  const tune = [[[event('whole', 'G4')]]]
  assert.deepEqual(read(score(tune, { showFingerings: false })), ['G: nothing'])
  assert.deepEqual(read(score(tune, { showNoteNames: false })), [': xxxxoooo'])
  const off = { showFingerings: false, showNoteNames: false }
  assert.deepEqual(read(score(tune, off)), [])
  assert.deepEqual(read(score(tune), 0, 1), [])
})

const PLACE = {
  isTop: false,
  isLower: false,
  hasSetup: false,
  hasNoteNames: false,
  hasFingerings: false,
}

function rowsOf(events: Event[], change: Partial<typeof PLACE>) {
  const measures = [{ clef: 'treble' as const, voices: [{ events }] }]
  return staffRows(measures, [], { ...PLACE, ...change })
}

test('each row on makes a staff taller, and names stand over fingerings', () => {
  const tune = [event('whole', 'G4')]
  const off = rowsOf(tune, {})
  const names = rowsOf(tune, { hasNoteNames: true })
  const both = rowsOf(tune, { hasNoteNames: true, hasFingerings: true })
  assert.ok(off.below < names.below)
  assert.ok(names.below < both.below)
  assert.ok(both.text.noteNames < both.text.fingerings)
})

test('a chord makes room for a name for each of its notes', () => {
  const one = rowsOf([event('whole', 'G4')], { hasNoteNames: true })
  const three = rowsOf([event('whole', 'G4+E4+B4')], { hasNoteNames: true })
  // Two more names, each 1.4 staff spaces of 10 units.
  assert.equal(Math.round(three.below - one.below), 28)
})

test('the rows start under the stems a beam may turn down', () => {
  const beamed = [event('eighth', 'F4'), event('eighth', 'E5')]
  const plain = rowsOf([event('quarter', 'F4')], { hasNoteNames: true })
  const turned = rowsOf(beamed, { hasNoteNames: true })
  assert.ok(turned.text.noteNames > plain.text.noteNames)
})
