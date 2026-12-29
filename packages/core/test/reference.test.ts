// Reading, playing, transposing, tablature, and MIDI files against what music21 and
// MuseScore make of the same files. fixtures/expected/README.md says how
// their answers were made.

import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, test } from 'node:test'
import {
  ACCIDENTAL_TEXT,
  durationTicks,
  eventStarts,
  exportMidi,
  importMidi,
  importMusicXml,
  isEmpty,
  midiNumber,
  performScore,
  readMxl,
  tabPositions,
  TICKS_PER_QUARTER,
  transposeScore,
  transposeScoreBy,
  unevenMeasures,
  type Interval,
  type Note,
  type Score,
} from '../src/index.ts'
import { readMidi, type At } from '../src/midi/read.ts'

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

function xmlOf(url: URL): string {
  const file = readFileSync(url)
  return url.pathname.endsWith('.mxl') ? readMxl(file) : file.toString()
}

function read({ name, url }: File) {
  return importMusicXml(xmlOf(url), name)
}

// The same file without the marks that `tools/verify/plain.py` takes out of
// what MuseScore plays, and that Gakufu does play: tempo words, dynamics,
// hairpins, the pedal, jumps, grace notes, and ornaments. The answers know
// nothing of them, so what is played is compared without them on both sides.
function readPlain({ name, url }: File) {
  const plain = xmlOf(url)
    .replaceAll(/<(words|dynamics|wedge|pedal|segno|coda)\b[^>]*\/>/g, '')
    .replaceAll(
      /<(words|dynamics|wedge|pedal|segno|coda)\b[^>]*>[^]*?<\/\1>/g,
      '',
    )
    .replaceAll(
      /(?<=<sound\b[^>]*) (dacapo|dalsegno|tocoda|fine|segno|coda)="[^"]*"/g,
      '',
    )
    .replaceAll(/<ornaments\b[^>]*>[^]*?<\/ornaments>/g, '')
    .replaceAll(/<note\b[^>]*>[^]*?<\/note>/g, (note) =>
      note.includes('<grace') ? '' : note,
    )
  return importMusicXml(plain, name)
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

// Every note of each staff's measures: "START LENGTH PITCH MIDI". The empty
// staff that a piano part gains when the file has only one is not the file's.
function notesRead({ score, report }: ReturnType<typeof read>): string[][][] {
  const hasGained = report.items.some(({ what }) =>
    /now a piano part with an empty (upper|lower) staff$/.test(what),
  )
  return score.parts
    .flatMap(({ staves }) => staves)
    .filter(({ measures }) => !hasGained || !measures.every(isEmpty))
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
      const imported = read(file)
      const { report } = imported
      const staves = notesRead(imported)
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

// What a score sounds, as one keyboard to a part can play it.
function heardFrom(score: Score): Heard[] {
  return asOnKeys(
    performScore(score).notes.map(({ start, length, midi, source }) => ({
      part: source.part,
      start,
      end: start + length,
      midi,
    })),
  )
}

// The notes that are only in one of two performances. MuseScore's files count
// time in 480ths of a quarter note, which is as near as they can agree.
function differences(heard: Heard[], reference: Omit<Heard, 'part'>[]) {
  const missing = [...reference]
  const extra = heard.filter((note) => {
    const index = missing.findIndex(
      ({ start, end, midi }) =>
        midi === note.midi &&
        Math.abs(start - note.start) < 0.006 &&
        Math.abs(end - start - (note.end - note.start)) < 0.006,
    )
    if (index >= 0) missing.splice(index, 1)
    return index < 0
  })
  return { extra, missing }
}

function expectedNotes(path: string): Omit<Heard, 'part'>[] {
  return expected(path).map((note: string) => {
    const [start = NaN, length = NaN, midi = NaN] = note.split(' ').map(Number)
    return { start, end: start + length, midi }
  })
}

// What MuseScore plays of a file with its fermatas taken out, as the MIDI
// file of the same name has it.
function expectedPlaying(name: string): Omit<Heard, 'part'>[] {
  return expectedNotes(`playing/${name}.json`)
}

// What MuseScore plays of a file as it is written: where it has fermatas
// that are compared, with them held.
function expectedHeld(name: string): Omit<Heard, 'part'>[] {
  const held = `held/${name}.json`
  return existsSync(new URL(held, EXPECTED))
    ? expectedNotes(held)
    : expectedPlaying(name)
}

const PLAYED = FILES.filter(({ name }) =>
  existsSync(new URL(`playing/${name}.json`, EXPECTED)),
)

describe('every note is played at the pitch, start, and length MuseScore plays it', () => {
  for (const file of PLAYED) {
    if (PLAYED_OTHERWISE.includes(file.name)) continue
    test(file.name, () => {
      const heard = heardFrom(readPlain(file).score)
      assert.deepEqual(differences(heard, expectedHeld(file.name)), {
        extra: [],
        missing: [],
      })
    })
  }
})

// A moment of a MIDI file in seconds, by the file's own tempos.
function secondsAt(
  tick: number,
  tempos: At<{ microseconds: number }>[],
  ticksPerQuarter: number,
): number {
  return tempos.reduce((seconds, { tick: from, microseconds }, index) => {
    const to = Math.min(tick, tempos[index + 1]?.tick ?? tick)
    const ticks = Math.max(0, to - from)
    return seconds + (ticks * microseconds) / 1_000_000 / ticksPerQuarter
  }, 0)
}

// What the MIDI file that a score is exported to sounds.
function heardInFile(score: Score): Heard[] {
  const { lines, tempos, ticksPerQuarter } = readMidi(exportMidi(score))
  return lines.flatMap(({ track, notes }) =>
    notes.map(({ start, end, midi }) => ({
      // The first track holds the tempos, and each part has one after it.
      part: track - 1,
      start: secondsAt(start, tempos, ticksPerQuarter),
      end: secondsAt(end, tempos, ticksPerQuarter),
      midi,
    })),
  )
}

describe('an exported MIDI file has every note at the time it is played', () => {
  for (const file of PLAYED) {
    test(file.name, () => {
      const { score } = read(file)
      const played = differences(heardInFile(score), heardFrom(score))
      assert.deepEqual(played, { extra: [], missing: [] })
      if (PLAYED_OTHERWISE.includes(file.name)) return
      const plain = heardInFile(readPlain(file).score)
      const reference = differences(plain, expectedHeld(file.name))
      assert.deepEqual(reference, { extra: [], missing: [] })
    })
  }
})

// Notes an import gives another length: what sounds at once there on one staff
// has three lengths, and Gakufu keeps two voices to a staff.
// "START MIDI: LENGTH, played LENGTH", in seconds.
const LENGTHS_CHANGED: Record<string, string[]> = {
  'kralik-einleitung': [
    '10.769 54: 0.769, played 1.538',
    '106.154 72: 1.795, played 2.053',
    '107.692 64: 0.769, played 0.256',
    '134.367 71: 0.129, played 0.259',
    '138.505 59: 0.129, played 0.259',
    '179.237 40: 0.776, played 2.069',
    '179.496 47: 0.259, played 1.293',
    '183.634 59: 0.259, played 1.293',
    '675.031 83: 1.795, played 2.566',
    '675.031 75: 1.538, played 2.053',
    '675.031 78: 1.538, played 2.309',
    '677.082 75: 0.256, played 1.026',
    '677.338 78: 0.256, played 0.769',
    '677.595 83: 0.256, played 0.513',
    '678.108 90: 2.051, played 2.822',
    '678.108 75: 1.538, played 1.796',
    '678.108 83: 1.538, played 2.309',
    '678.108 87: 1.538, played 2.566',
    '680.415 83: 0.256, played 0.769',
    '680.672 87: 0.256, played 0.513',
  ],
  'quilter-interlude': [
    '0.000 40: 0.870, played 1.739',
    '0.000 57: 0.870, played 1.739',
    '0.000 60: 0.870, played 1.739',
  ],
  'quilter-prelude': [
    '4.348 63: 1.304, played 2.609',
    '26.087 49: 3.043, played 2.609',
  ],
}

function importedMidi(path: string) {
  return importMidi(readFileSync(new URL(path, EXPECTED)), 'midi')
}

describe('a MIDI file MuseScore made is imported as the notes MuseScore plays', () => {
  for (const { name } of PLAYED) {
    test(name, () => {
      const { score, report } = importedMidi(`midi/${name}.mid`)
      assert.deepEqual(unevenMeasures(score), [])
      const { extra, missing } = differences(
        heardFrom(score),
        expectedPlaying(name),
      )
      const changed = extra.map((note) => {
        const index = missing.findIndex(
          ({ start, midi }) =>
            midi === note.midi && Math.abs(start - note.start) < 0.006,
        )
        const [played] = index >= 0 ? missing.splice(index, 1) : []
        assert.ok(played, `MuseScore has no ${note.midi} at ${note.start}`)
        const length = (note.end - note.start).toFixed(3)
        const wanted = (played.end - played.start).toFixed(3)
        return `${note.start.toFixed(3)} ${note.midi}: ${length}, played ${wanted}`
      })
      assert.deepEqual(missing, [])
      assert.deepEqual(changed, LENGTHS_CHANGED[name] ?? [])
      const isReported = report.items.some(({ what }) =>
        what.startsWith('Notes of a third voice'),
      )
      assert.equal(isReported, changed.length > 0)
    })
  }
})

test('a MIDI file whose notes are all let go early is imported at their written lengths', () => {
  const { score } = importedMidi('midi-with-instruments/hensel-bitte.mid')
  assert.deepEqual(
    differences(heardFrom(score), expectedPlaying('hensel-bitte')),
    { extra: [], missing: [] },
  )
  assert.deepEqual(
    score.parts.map(({ instrument, staves }) => [instrument, staves.length]),
    [
      ['recorder', 1],
      ['piano', 2],
    ],
  )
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
