// A passage played round and round, on a clock that the test moves.

import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import {
  newScore,
  performPassage,
  setGlissando,
  setGraceNotes,
  setLegato,
  setMeasureMeta,
  setPickup,
  setTime,
  setTremoloToNext,
  TICKS_PER_QUARTER,
  wholeMeasures,
  writeEvents,
  type DurationBase,
  type Event,
  type Instrument,
  type Passage,
  type Score,
  type Step,
} from '@gakufu/core'
import { Player } from '../src/player.ts'
import {
  clicksFrom,
  clockGoesOn,
  clockTime,
  notesFrom,
  standInForAudio,
} from './audioClock.ts'

standInForAudio()

function note(step: Step, base: DurationBase, tieToNext = false): Event {
  return {
    duration: { base, dots: 0 },
    notes: [{ step, alter: 0, octave: 4, ...(tieToNext && { tieToNext }) }],
  }
}

// Two measures, for a piano if no other is said, the first in four-four, with
// these events in the first and these in the second. With no tempo written, a quarter note lasts
// half a second.
function twoMeasures(
  first: Event[],
  second: Event[],
  beats = 4,
  instrument: Instrument = 'piano',
): Score {
  const inFour = newScore({
    id: 'test',
    title: 'Test',
    instrument,
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  })
  const score = setTime(inFour, 1, { beats, beatType: 4 })
  const start = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }
  return writeEvents(
    writeEvents(score, start, first).score,
    { ...start, measure: 1 },
    second,
  ).score
}

const BOTH = wholeMeasures(0, 1)
const HALVES = twoMeasures(
  [note('C', 'half'), note('D', 'half')],
  [note('E', 'half'), note('F', 'half')],
)

const FIRST = { part: 0, staff: 0, measure: 0, voice: 0, event: 0 }
// The first note of each measure has a small G before it, which is played in
// the last sixteenth of a second before its beat.
const G_BEFORE = {
  pitches: [{ step: 'G' as const, alter: 0 as const, octave: 4 }],
  slashed: true as const,
}
const GRACED = setGraceNotes(
  setGraceNotes(HALVES, FIRST, G_BEFORE),
  { ...FIRST, measure: 1 },
  G_BEFORE,
)

let player: Player
let pressed: number

beforeEach(() => {
  player = new Player()
  pressed = clockTime()
})

// A piano note is let go this long before its sound has died away.
const RELEASE_SECONDS = 0.15

// The notes heard since Play was pressed: each one's pitch, and when it
// started and was let go, in seconds from the start of the first.
function heard(): [midi: number, start: number, letGo: number][] {
  const notes = notesFrom(pressed)
  const first = notes[0]?.start ?? 0
  return notes.map(({ midi, start, stop }) => [
    midi,
    start - first,
    stop - RELEASE_SECONDS - first,
  ])
}

function rounded(notes: number[][]): number[][] {
  return notes.map((one) => one.map((value) => Number(value.toFixed(6))))
}

// Each passage with what one round of it is at the speed written: its notes,
// each with when it starts and is let go, and how long it lasts.
const PASSAGES: [
  name: string,
  score: Score,
  passage: Passage,
  round: [midi: number, start: number, letGo: number][],
  lasts: number,
][] = [
  [
    'that starts with a pickup',
    setPickup(
      twoMeasures(
        [note('G', 'quarter')],
        [note('C', 'half'), note('D', 'half')],
      ),
      0,
      true,
    ),
    BOTH,
    [
      [67, 0, 0.5],
      [60, 0.5, 1.5],
      [62, 1.5, 2.5],
    ],
    2.5,
  ],
  [
    'whose time signature changes',
    twoMeasures(
      [note('C', 'half'), note('D', 'half')],
      [note('E', 'half'), note('F', 'quarter')],
      3,
    ),
    BOTH,
    [
      [60, 0, 1],
      [62, 1, 2],
      [64, 2, 3],
      [65, 3, 3.5],
    ],
    3.5,
  ],
  [
    'with a tie over its end',
    twoMeasures(
      [note('C', 'half'), note('G', 'half', true)],
      [note('G', 'whole')],
    ),
    wholeMeasures(0, 0),
    [
      [60, 0, 1],
      [67, 1, 2],
    ],
    2,
  ],
  [
    'whose tempo changes',
    setMeasureMeta(HALVES, 1, { tempo: 60 }),
    BOTH,
    [
      [60, 0, 1],
      [62, 1, 2],
      [64, 2, 4],
      [65, 4, 6],
    ],
    6,
  ],
  [
    'whose first note has a small note before it',
    GRACED,
    wholeMeasures(0, 0),
    [
      [67, 0, 0.0625],
      [60, 0.0625, 1.0625],
      [62, 1.0625, 2.0625],
    ],
    2,
  ],
  [
    'that starts in the middle of a tremolo between two notes',
    setTremoloToNext(HALVES, FIRST, 1),
    { first: 0, from: 2 * TICKS_PER_QUARTER, last: 0, to: 'end' },
    [
      [60, 0, 0.25],
      [62, 0.25, 0.5],
      [60, 0.5, 0.75],
      [62, 0.75, 1],
    ],
    1,
  ],
  [
    'that ends on a glissando',
    setGlissando(HALVES, FIRST, 'straight'),
    { first: 0, from: 0, last: 0, to: 2 * TICKS_PER_QUARTER },
    [
      [60, 0, 2 / 3],
      [61, 2 / 3, 1],
    ],
    1,
  ],
]

const ROUNDS = 120
// Far shorter than the 21 microseconds a sample lasts.
const MOST_OFF_SECONDS = 1e-9

for (const [name, score, passage, round, lasts] of PASSAGES) {
  for (const speed of [0.4, 0.85, 1, 1.5]) {
    test(`a passage ${name} is in time after ${ROUNDS} rounds at ${speed * 100}% speed`, async (t) => {
      player.setTempoScale(speed)
      player.loadPassage(performPassage(score, passage))
      void player.play()
      await clockGoesOn((ROUNDS * lasts) / speed)
      player.stop()
      const notes = heard().slice(0, (ROUNDS - 1) * round.length)
      assert.equal(notes.length, (ROUNDS - 1) * round.length)
      const off = notes.map(([midi, start, letGo], index) => {
        const [wanted, from, to] = round[index % round.length] ?? []
        assert.ok(wanted === midi && from !== undefined && to !== undefined)
        const before = Math.floor(index / round.length) * lasts
        return Math.max(
          Math.abs(start - (before + from) / speed),
          Math.abs(letGo - (before + to) / speed),
        )
      })
      const most = Math.max(...off)
      t.diagnostic(`at most ${most.toExponential(1)} s off`)
      assert.ok(most < MOST_OFF_SECONDS)
    })
  }
}

test('a passage shorter than what is given to the clock ahead has no round left out', async () => {
  const short = twoMeasures([note('C', '64th'), note('D', '64th')], [])
  // A 64th note is 420 ticks.
  const passage: Passage = { first: 0, from: 0, last: 0, to: 840 }
  player.loadPassage(performPassage(short, passage))
  void player.play()
  await clockGoesOn(2)
  player.stop()
  const starts = heard().map(([, start]) => start)
  assert.deepEqual(rounded([starts.slice(0, 4)]), [
    [0, 0.03125, 0.0625, 0.09375],
  ])
  assert.equal(starts.length, 63)
})

test('a changed passage is heard from the next round, and what sounds is played out', async () => {
  player.loadPassage(performPassage(HALVES, BOTH))
  void player.play()
  await clockGoesOn(3)
  player.changePassage(performPassage(HALVES, wholeMeasures(1, 1)))
  await clockGoesOn(4)
  assert.deepEqual(rounded(heard()), [
    [60, 0, 1],
    [62, 1, 2],
    [64, 2, 3],
    [65, 3, 4],
    [64, 4, 5],
    [65, 5, 6],
    [64, 6, 7],
  ])
  player.stop()
})

test('a passage changed several times in one round, once with its next round given to the clock, plays the last', async () => {
  player.loadPassage(performPassage(HALVES, wholeMeasures(0, 0)))
  void player.play()
  await clockGoesOn(1.6)
  player.changePassage(performPassage(HALVES, wholeMeasures(1, 1)))
  player.changePassage(performPassage(HALVES, BOTH))
  await clockGoesOn(4.5)
  assert.deepEqual(rounded(heard()), [
    [60, 0, 1],
    [62, 1, 2],
    [60, 2, 3],
    [62, 3, 4],
    [64, 4, 5],
    [65, 5, 6],
    [60, 6, 7],
  ])
  player.stop()
})

test('a new speed goes on from the place in the round, and the rounds after it keep to it', async () => {
  player.loadPassage(performPassage(HALVES, wholeMeasures(0, 0)))
  void player.play()
  // The first note starts a twentieth of a second after Play.
  await clockGoesOn(2.55)
  assert.ok(Math.abs(player.position - 0.5) < 1e-6)
  player.setTempoScale(0.5)
  assert.ok(Math.abs(player.position - 0.5) < 1e-6)
  await clockGoesOn(8)
  assert.deepEqual(rounded(heard()), [
    [60, 0, 1],
    [62, 1, 2],
    [60, 2, 3.5],
    [62, 3.5, 5.5],
    [60, 5.5, 7.5],
    [62, 7.5, 9.5],
    [60, 9.5, 11.5],
  ])
  player.stop()
})

test('a passage that is stopped lets go of what sounds as at the end of a note, and what was to come is not heard', async () => {
  player.loadPassage(performPassage(HALVES, wholeMeasures(0, 0)))
  void player.play()
  await clockGoesOn(1.55)
  player.stop()
  await clockGoesOn(3)
  // The second note is let go a fiftieth of a second after the press.
  assert.deepEqual(rounded(heard()), [
    [60, 0, 1],
    [62, 1, 1.52],
  ])
})

test('a passage whose sound was paused goes on from its place, round and round', async () => {
  player.loadPassage(performPassage(HALVES, wholeMeasures(0, 0)))
  void player.play()
  await clockGoesOn(3.05)
  player.pause()
  assert.ok(Math.abs(player.position - 1) < 1e-6)
  await clockGoesOn(5)
  pressed = clockTime()
  void player.play()
  await clockGoesOn(2.5)
  assert.deepEqual(rounded(heard()), [
    [62, 0, 1],
    [60, 1, 2],
    [62, 2, 3],
  ])
  player.stop()
})

test('a passage changed after the small notes of its next round were given to the clock has those of the changed one alone', async () => {
  player.loadPassage(performPassage(GRACED, wholeMeasures(0, 0)))
  void player.play()
  await clockGoesOn(1.6)
  const higher = setGraceNotes(
    GRACED,
    { ...FIRST, measure: 1 },
    { ...G_BEFORE, pitches: [{ step: 'A', alter: 0, octave: 4 }] },
  )
  player.changePassage(performPassage(higher, wholeMeasures(1, 1)))
  await clockGoesOn(1.6)
  assert.deepEqual(rounded(heard()), [
    [67, 0, 0.0625],
    [60, 0.0625, 1.0625],
    [62, 1.0625, 2.0625],
    [69, 2, 2.0625],
    [64, 2.0625, 3.0625],
    [65, 3.0625, 4.0625],
  ])
  player.stop()
})

const FOUR_BEATS = [-2, -1.5, -1, -0.5].map((time) => ({
  time,
  isDownbeat: time === -2,
}))

test('beats count in to the first round alone, and a new speed is counted at too', async () => {
  player.loadPassage(performPassage(HALVES, wholeMeasures(0, 0)))
  void player.play(0, FOUR_BEATS)
  await clockGoesOn(1.05)
  assert.equal(player.position, 0)
  player.setTempoScale(0.5)
  await clockGoesOn(8)
  player.stop()
  const from = pressed + 0.05
  assert.deepEqual(
    clicksFrom(pressed).map(({ start, isDownbeat }) => [
      Number((start - from).toFixed(6)),
      isDownbeat,
    ]),
    [
      [0, true],
      [0.5, false],
      [1, false],
      [2, false],
    ],
  )
  assert.deepEqual(
    rounded(notesFrom(pressed).map(({ midi, start }) => [midi, start - from])),
    [
      [60, 3],
      [62, 5],
      [60, 7],
    ],
  )
})

test('the small notes before the first round sound in the last beat that counts in to it', async () => {
  player.loadPassage(performPassage(GRACED, wholeMeasures(0, 0)))
  void player.play(0, FOUR_BEATS)
  await clockGoesOn(2.5)
  player.stop()
  const [firstClick] = clicksFrom(pressed)
  assert.ok(firstClick)
  assert.deepEqual(
    rounded(
      notesFrom(pressed).map(({ midi, start }) => [
        midi,
        start - firstClick.start,
      ]),
    ),
    [
      [67, 1.9375],
      [60, 2],
    ],
  )
})

test('a passage changed while it is counted in starts as it was changed', async () => {
  player.loadPassage(performPassage(HALVES, wholeMeasures(0, 0)))
  void player.play(0, FOUR_BEATS)
  await clockGoesOn(1)
  player.changePassage(performPassage(HALVES, wholeMeasures(1, 1)))
  assert.deepEqual(
    player.heard.performance.measures.map(({ measure }) => measure),
    [1],
  )
  await clockGoesOn(2)
  assert.deepEqual(
    notesFrom(pressed).map(({ midi }) => midi),
    [64],
  )
  player.stop()
})

test('a passage that lasts no time is refused', () => {
  const nothing = { notes: [], measures: [], pedals: [], length: 0 }
  assert.throws(() => player.loadPassage(nothing), RangeError)
})

// A half note hammered on to another, and that slid to a third: one stroke.
const JOINED = (() => {
  const plain = twoMeasures(
    [note('C', 'half'), note('D', 'half')],
    [note('E', 'half'), note('F', 'half')],
    4,
    'guitar',
  )
  const hammered = setLegato(plain, FIRST, 0, 'hammerOn')
  return setLegato(hammered, { ...FIRST, event: 1 }, 0, 'slide')
})()

// The notes struck since Play was pressed, each with when, and with the
// pitches it goes on to, in seconds from the start of the first.
function struckAndMoved() {
  const notes = notesFrom(pressed)
  const first = notes[0]?.start ?? 0
  const from = (time: number) => Number((time - first).toFixed(6))
  return notes.map(({ midi, start, pitches }) => [
    midi,
    from(start),
    pitches
      .filter((pitch) => pitch.midi !== midi)
      .map((pitch) => [pitch.midi, from(pitch.time)]),
  ])
}

test('a passage of joined notes strikes the first of them once a round, and the others come in time in every round', async () => {
  player.loadPassage(performPassage(JOINED, BOTH))
  void player.play()
  await clockGoesOn(8.5)
  player.stop()
  const round = (start: number) => [
    [
      60,
      start,
      [
        [62, start + 1],
        [62, Number((start + 5 / 3).toFixed(6))],
        [64, start + 2],
      ],
    ],
    [65, start + 3, []],
  ]
  assert.deepEqual(struckAndMoved().slice(0, 4), [...round(0), ...round(4)])
})

test('a passage from the second of two joined notes strikes it at the start of each round', async () => {
  const passage = {
    first: 0,
    from: 2 * TICKS_PER_QUARTER,
    last: 0,
    to: 'end' as const,
  }
  player.loadPassage(performPassage(JOINED, passage))
  void player.play()
  await clockGoesOn(3.5)
  player.stop()
  assert.deepEqual(
    struckAndMoved().map(([midi, start]) => [midi, start]),
    [
      [62, 0],
      [62, 1],
      [62, 2],
      [62, 3],
    ],
  )
})

test('a new speed in a later round of joined notes moves the rest of its pitches with it', async () => {
  player.loadPassage(performPassage(JOINED, wholeMeasures(0, 0)))
  void player.play()
  // A half of the way to the hammered note of the second round.
  await clockGoesOn(2.55)
  player.setTempoScale(0.5)
  await clockGoesOn(1.5)
  player.stop()
  const second = struckAndMoved()[1]
  assert.deepEqual(second?.slice(0, 2), [60, 2])
  const [, , moves] = second ?? []
  // Half a second was left to it, which now takes one.
  assert.deepEqual(Array.isArray(moves) && moves[0], [62, 3.5])
})
