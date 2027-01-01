import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  setCompared,
  linesOfScore,
  markUnsure,
  newScore,
  passAsRight,
  putOctaveLine,
  setClef,
  setMeasureMeta,
  setPickup,
  setSound,
  soundOf,
  takeLine,
  togglePedal,
  unsureOfTakes,
  writeEvents,
  type DurationBase,
  type Event,
  type Note,
  type Pitch,
  type Score,
} from '../src/index.ts'

const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const

// 'C4', or 'C4~' for one tied to the next.
function note(name: string): Note {
  const step = STEPS.find((candidate) => candidate === name[0])
  if (!step) throw new RangeError(`${name} names no note`)
  return {
    step,
    alter: 0,
    octave: Number(name[1]),
    ...(name.endsWith('~') && { tieToNext: true }),
  }
}

// A note or a chord as its notes low to high, and 'r' for a rest.
function play(
  names: string,
  base: DurationBase,
  marks: Partial<Event> = {},
): Event {
  const notes = names === 'r' ? [] : names.split(' ').map(note)
  return { duration: { base, dots: 0 }, notes, ...marks }
}

function write(
  score: Score,
  at: { staff: number; measure: number; voice: number },
  events: Event[],
): Score {
  return writeEvents(score, { part: 0, tick: 0, ...at }, events).score
}

function blankPiano(): Score {
  return newScore({
    id: 'piece',
    title: 'Piece',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
}

// Two measures for the piano. The right hand has two voices in the first,
// with the words, the chord names, and a tie into the second in its upper
// one. The left hand has a voice of its own, with the pedal.
function pianoPiece(): Score {
  const right = write(blankPiano(), { staff: 0, measure: 0, voice: 0 }, [
    play('E4 G4', 'half', {
      chordSymbol: 'C',
      lyrics: [{ verse: 1, text: 'Long' }],
    }),
    play('F4~ A4~', 'half', {
      chordSymbol: 'F',
      lyrics: [{ verse: 1, text: 'day' }],
    }),
    play('F4 A4', 'half'),
    play('G4', 'half', { lyrics: [{ verse: 1, text: 'done' }] }),
  ])
  const lower = write(right, { staff: 0, measure: 0, voice: 1 }, [
    play('C4', 'half', { fermata: true }),
  ])
  const left = write(lower, { staff: 1, measure: 0, voice: 0 }, [
    play('C3', 'half'),
    play('G2', 'half'),
    play('C2', 'whole'),
  ])
  const start = { part: 0, staff: 1, measure: 0, voice: 0, event: 0 }
  return togglePedal(left, start, { ...start, event: 1 })
}

function spelled({ step, octave }: Pitch): string {
  return step + octave
}

// The events of each measure of a staff's voice, as `play` writes them.
function read(score: Score, staff = 0, voice = 0): string[][] {
  const measures = score.parts[0]?.staves[staff]?.measures ?? []
  return measures.map(({ voices }) =>
    (voices[voice]?.events ?? []).map(
      ({ notes, duration }) =>
        `${notes.map((one) => spelled(one) + (one.tieToNext ? '~' : '')).join(' ') || 'r'}:${duration.base}`,
    ),
  )
}

const UPPER = { part: 0, staff: 0, voice: 0 }
const LOWER = { part: 0, staff: 0, voice: 1 }
const RIGHT = { part: 0, staff: 0 }
const LEFT = { part: 0, staff: 1, voice: 0 }

test('a piano piece offers each voice and hand from the top, and a hand of two voices whole', () => {
  assert.deepEqual(linesOfScore(pianoPiece()), [UPPER, LOWER, RIGHT, LEFT])
})

test('a score with no notes offers its first staff', () => {
  const blank = newScore({
    id: 'blank',
    title: 'Blank',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  assert.deepEqual(linesOfScore(blank), [UPPER])
})

test('the right hand’s upper voice becomes a recorder part with each chord’s highest note, and keeps its ties, words, and chord names', () => {
  const piece = pianoPiece()
  const made = takeLine(piece, UPPER, {
    instrument: 'recorder',
    chordNote: 'highest',
  })
  assert.deepEqual(read(made), [
    ['G5:half', 'A5~:half'],
    ['A5:half', 'G5:half'],
  ])
  const [part, ...others] = made.parts
  assert.deepEqual(others, [])
  assert.equal(part?.instrument, 'recorder')
  assert.deepEqual(part.recorder, { size: 'soprano', system: 'baroque' })
  assert.deepEqual(
    part.staves.map(({ measures }) => measures.map(({ clef }) => clef)),
    [['treble8va', 'treble8va']],
  )
  const events = part.staves[0]?.measures.flatMap(
    ({ voices }) => voices[0]?.events ?? [],
  )
  assert.deepEqual(
    events?.map(({ chordSymbol, lyrics }) => [chordSymbol, lyrics?.[0]?.text]),
    [
      ['C', 'Long'],
      ['F', 'day'],
      [undefined, undefined],
      [undefined, 'done'],
    ],
  )
  assert.deepEqual(piece, pianoPiece())
})

test('a chord can give its lowest note', () => {
  const made = takeLine(pianoPiece(), UPPER, {
    instrument: 'recorder',
    chordNote: 'lowest',
  })
  assert.deepEqual(read(made), [
    ['E5:half', 'F5~:half'],
    ['F5:half', 'G5:half'],
  ])
})

test('a tie goes where the note it leads to is not the one taken', () => {
  const tied = write(pianoPiece(), { staff: 0, measure: 0, voice: 0 }, [
    play('E4 G4~', 'half'),
    play('G4 C5', 'half'),
  ])
  const made = takeLine(tied, UPPER, {
    instrument: 'recorder',
    chordNote: 'highest',
  })
  assert.deepEqual(read(made)[0], ['G5:half', 'C6:half'])
})

test('a tie before a repeat’s end goes where the next chord gives another note, and stays where it can only lead back to the start', () => {
  const repeated = setMeasureMeta(pianoPiece(), 0, { repeatEnd: true })
  const tiedInto = (next: string) => {
    const tied = write(repeated, { staff: 0, measure: 0, voice: 0 }, [
      play('C4 E4', 'half'),
      play('C4 E4~', 'half'),
      play(next, 'whole'),
    ])
    const to = { instrument: 'recorder', chordNote: 'highest' } as const
    return read(takeLine(tied, UPPER, to))
  }
  assert.deepEqual(tiedInto('E4 G4'), [['E5:half', 'E5:half'], ['G5:whole']])
  assert.deepEqual(tiedInto('D4 G4'), [['E5:half', 'E5~:half'], ['G5:whole']])
})

test('a syllable held over a chord’s tie lasts to the same note, over as many places as the notes taken give', () => {
  const sung = (events: Event[], chordNote: 'highest' | 'lowest') => {
    const piece = write(
      blankPiano(),
      { staff: 0, measure: 0, voice: 0 },
      events,
    )
    const made = takeLine(piece, UPPER, { instrument: 'recorder', chordNote })
    const [first] =
      made.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []
    return [read(made)[0], first?.lyrics?.[0]?.heldOver]
  }
  const held = (heldOver?: number) => ({
    lyrics: [{ verse: 1, text: 'a', ...(heldOver && { heldOver }) }],
  })
  const rest = [play('A4', 'quarter'), play('B4', 'quarter')]
  // The C goes on sounding through the second quarter, and no other note is
  // sung there until the E alone is taken of the first.
  const tiedUnder = (heldOver?: number) => [
    play('C4~ E4', 'quarter', held(heldOver)),
    play('C4', 'quarter'),
    ...rest,
  ]
  assert.deepEqual(sung(tiedUnder(), 'highest'), [
    ['E5:quarter', 'C5:quarter', 'A5:quarter', 'B5:quarter'],
    1,
  ])
  assert.deepEqual(sung(tiedUnder(1), 'highest'), [
    ['E5:quarter', 'C5:quarter', 'A5:quarter', 'B5:quarter'],
    2,
  ])
  // The G is sung at the second quarter, and the E alone is only held.
  const tiedInto = [
    play('E4~', 'quarter', held(1)),
    play('E4 G4', 'quarter'),
    ...rest,
  ]
  assert.deepEqual(sung(tiedInto, 'lowest'), [
    ['E5~:quarter', 'E5:quarter', 'A5:quarter', 'B5:quarter'],
    undefined,
  ])
  assert.deepEqual(sung(tiedInto, 'highest'), [
    ['E5:quarter', 'G5:quarter', 'A5:quarter', 'B5:quarter'],
    1,
  ])
})

test('a lower voice taken alone has rests where it was silent', () => {
  const made = takeLine(pianoPiece(), LOWER, {
    instrument: 'recorder',
    chordNote: 'highest',
  })
  assert.deepEqual(read(made), [['C5:half', 'r:half'], ['r:whole']])
  const first = made.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events[0]
  assert.equal(first?.fermata, true)
})

test('a lower voice taken from a pickup measure is as short as the pickup', () => {
  const short = write(
    newScore({
      id: 'short',
      title: 'Short',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 2,
    }),
    { staff: 0, measure: 0, voice: 0 },
    [play('G4', 'quarter')],
  )
  const lower = write(short, { staff: 0, measure: 1, voice: 1 }, [
    play('C4', 'whole'),
  ])
  const made = takeLine(setPickup(lower, 0, true), LOWER, {
    instrument: 'guitar',
  })
  assert.deepEqual(read(made), [['r:quarter'], ['C3:whole']])
})

test('a left hand in the bass clef is written in the new instrument’s clef where it sounds, or octaves higher where that is asked', () => {
  const to = { instrument: 'recorder', chordNote: 'highest' } as const
  for (const at of [to, { instrument: 'guitar' } as const]) {
    const asItSounds = takeLine(pianoPiece(), LEFT, at)
    assert.deepEqual(read(asItSounds), [['C3:half', 'G2:half'], ['C2:whole']])
  }
  const higher = takeLine(pianoPiece(), LEFT, { ...to, octaves: 2 })
  assert.deepEqual(read(higher), [['C5:half', 'G4:half'], ['C4:whole']])
  const measure = higher.parts[0]?.staves[0]?.measures[0]
  assert.equal(measure?.clef, 'treble8va')
  assert.deepEqual(
    measure.voices[0]?.events.map((event) => Object.keys(event).toSorted()),
    [
      ['duration', 'notes'],
      ['duration', 'notes'],
    ],
  )
})

test('a hand that changes clef keeps its melody, under one clef', () => {
  const changing = setClef(
    pianoPiece(),
    { part: 0, staff: 1, measure: 1 },
    'treble',
  )
  const made = takeLine(changing, LEFT, { instrument: 'guitar' })
  assert.deepEqual(read(made), [['C3:half', 'G2:half'], ['C2:whole']])
  assert.deepEqual(
    made.parts[0]?.staves[0]?.measures.map(({ clef }) => clef),
    ['treble8vb', 'treble8vb'],
  )
})

test('a guitar is given both voices of a hand, and its chords whole', () => {
  const made = takeLine(pianoPiece(), RIGHT, { instrument: 'guitar' })
  assert.deepEqual(read(made), [
    ['E3 G3:half', 'F3~ A3~:half'],
    ['F3 A3:half', 'G3:half'],
  ])
  assert.deepEqual(read(made, 0, 1), [['C3:half', 'r:half'], []])
})

test('small notes move with the note they come before, and one note of a chord is not rolled', () => {
  const blank = newScore({
    id: 'small',
    title: 'Small notes',
    instrument: 'piano',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const grace = { pitches: [{ step: 'D', alter: 0, octave: 4 } as const] }
  const score = write(blank, { staff: 0, measure: 0, voice: 0 }, [
    play('C4 E4', 'whole', { grace, arpeggio: 'up' }),
  ])
  const taken = takeLine(
    score,
    { part: 0, staff: 0 },
    { instrument: 'recorder', chordNote: 'highest' },
  )
  // A soprano recorder sounds an octave above the page.
  const [event] =
    taken.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? []
  assert.deepEqual(event?.notes, [{ step: 'E', alter: 0, octave: 5 }])
  assert.deepEqual(event?.grace?.pitches, [{ step: 'D', alter: 0, octave: 5 }])
  assert.equal(event?.arpeggio, undefined)
})

test('one hand of a piano stays on its staff as it was, beside an empty one', () => {
  const lined = putOctaveLine(
    pianoPiece(),
    { part: 0, staff: 1 },
    {
      kind: '8vb',
      from: { measure: 1, tick: 0 },
      to: { measure: 2, tick: 0 },
    },
  )
  const made = takeLine(lined, LEFT, { instrument: 'piano' })
  assert.deepEqual(made.parts[0]?.staves[1], lined.parts[0]?.staves[1])
  assert.deepEqual(read(made, 0), [['r:whole'], ['r:whole']])
  const measure = made.parts[0]?.staves[0]?.measures[0]
  assert.equal(measure?.clef, 'treble')
})

test('a measure left unsure still is in the score made of it, and one passed as right, or compared with its page, is to be looked at again', () => {
  const at = { part: 0, staff: 0, measure: 0 }
  const unsure = markUnsure(pianoPiece(), [at], 'page')
  const passed = passAsRight(unsure, [
    { at: { ...at, measure: 1 }, finding: 'low 1' },
  ])
  const made = takeLine(setCompared(passed, [2], true), UPPER, {
    instrument: 'recorder',
    chordNote: 'highest',
  })
  assert.deepEqual(unsureOfTakes(made), [at])
  assert.equal(made.measures[2]?.compared, undefined)
  assert.equal(made.parts[0]?.staves[0]?.measures[1]?.passed, undefined)
})

test('a guitar’s line for another instrument has no guitar’s marks, no places on a neck, and no imported sound, and for a guitar has them all', () => {
  const blank = newScore({
    id: 'strings',
    title: 'Strings',
    instrument: 'guitar',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 1,
  })
  const onString = (name: string, fret: number, marks: Partial<Note>) => ({
    ...play(name, 'quarter'),
    notes: [{ ...note(name), string: 2, fret, ...marks }],
  })
  const written = write(blank, { staff: 0, measure: 0, voice: 0 }, [
    onString('C4', 1, { legato: 'hammerOn', slideIn: 'up' }),
    onString('D4', 3, { bend: { by: 2 } }),
    onString('E4', 5, { slideOut: 'down', pluck: 'i' }),
    play('F4', 'quarter', { articulations: ['staccato'] }),
  ])
  const guitar = setSound(written, 0, {
    font: 'abc-1',
    fontName: 'Tones',
    bank: 0,
    program: 24,
    name: 'Pluck',
  })
  const line = { part: 0, staff: 0 }
  assert.deepEqual(takeLine(guitar, line, { instrument: 'guitar' }), guitar)
  const [part] = takeLine(guitar, line, { instrument: 'piano' }).parts
  assert.ok(part)
  assert.equal(soundOf(part), 'piano')
  assert.deepEqual(part.staves[0]?.measures[0]?.voices[0]?.events, [
    play('C5', 'quarter'),
    play('D5', 'quarter'),
    play('E5', 'quarter'),
    play('F5', 'quarter', { articulations: ['staccato'] }),
  ])
})
