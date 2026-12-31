import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Hand } from '@gakufu/core'
import {
  chooseFingers,
  type Handful,
  type PlayedKey,
} from '../src/hands/pianoFingers.ts'

const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const HANDS: Hand[] = ['right', 'left']
const MIDDLE_C = 60

// The hand's fingers for some keys struck one after another, each a list of
// semitones above middle C: "1", or "1 3 5" for three struck together.
function fingersFor(struck: number[][], hand: Hand, tonic?: number): string[] {
  const handfuls = struck.map((keys) => ({
    keys: keys.map((semitones) => ({ midi: MIDDLE_C + semitones })),
    ...(tonic !== undefined && { tonic }),
  }))
  return chooseFingers(handfuls, hand).map((fingers) => fingers.join(' '))
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24]
const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11, 12, 14, 15, 17, 19, 20, 23, 24]

// Two octaves up, the right hand's fingers and then the left's. Where the
// thumb and the fourth finger go is as two method books' charts have it.
const MAJOR_FINGERS: Record<string, [right: string, left: string]> = {
  C: ['123123412312345', '543213214321321'],
  Db: ['231234123123412', '321432132143212'],
  D: ['123123412312345', '543213214321321'],
  Eb: ['212341231234123', '321432132143212'],
  E: ['123123412312345', '543213214321321'],
  F: ['123412312341234', '543213214321321'],
  'F#': ['234123123412345', '432132143213212'],
  G: ['123123412312345', '543213214321321'],
  Ab: ['231231234123123', '321432132143212'],
  A: ['123123412312345', '543213214321321'],
  Bb: ['212312341231234', '321432132143212'],
  B: ['123123412312345', '432143213214321'],
}
const MINOR_FINGERS: Record<string, [right: string, left: string]> = {
  C: ['123123412312345', '543213214321321'],
  Db: ['231231234123123', '321432132143212'],
  D: ['123123412312345', '543213214321321'],
  Eb: ['212341231234123', '214321321432132'],
  E: ['123123412312345', '543213214321321'],
  'F#': ['231231234123123', '432132143213212'],
  G: ['123123412312345', '543213214321321'],
  Ab: ['231231234123123', '321432132143212'],
  A: ['123123412312345', '543213214321321'],
  Bb: ['212312341231234', '543214321321432'],
  B: ['123123412312345', '432143213214321'],
}

test('scales have the fingers that method books teach, up and down, in every key', () => {
  const check = (
    fingers: Record<string, [string, string]>,
    scale: number[],
  ): void => {
    for (const [key, expected] of Object.entries(fingers)) {
      const tonic = KEYS.indexOf(key)
      const up = scale.map((semitones) => [tonic + semitones])
      for (const [index, hand] of HANDS.entries()) {
        const found = fingersFor(
          [...up, ...up.slice(0, -1).toReversed()],
          hand,
          tonic,
        ).join('')
        const goingUp = expected[index] ?? ''
        const goingDown = [...goingUp].slice(0, -1).toReversed().join('')
        assert.equal(found, goingUp + goingDown, `${key} ${hand}`)
      }
    }
  }
  check(MAJOR_FINGERS, MAJOR)
  check(MINOR_FINGERS, HARMONIC_MINOR)
})

type Shape = { name: string; keys: number[]; right: string; left: string }

// Shapes whose fingers are the same whether they are struck or broken.
const TRIADS: Shape[] = [
  { name: 'major', keys: [0, 4, 7], right: '1 3 5', left: '5 3 1' },
  { name: 'major 1st', keys: [4, 7, 12], right: '1 2 5', left: '5 3 1' },
  { name: 'major 2nd', keys: [7, 12, 16], right: '1 3 5', left: '5 2 1' },
  { name: 'minor', keys: [0, 3, 7], right: '1 3 5', left: '5 3 1' },
  { name: 'minor 1st', keys: [3, 7, 12], right: '1 2 5', left: '5 3 1' },
  { name: 'minor 2nd', keys: [7, 12, 15], right: '1 3 5', left: '5 2 1' },
]
const WIDER: Shape[] = [
  { name: 'seventh', keys: [0, 4, 7, 10], right: '1 2 3 5', left: '5 3 2 1' },
  { name: 'major 7', keys: [0, 4, 7, 11], right: '1 2 3 5', left: '5 3 2 1' },
  { name: 'minor 7', keys: [0, 3, 7, 10], right: '1 2 3 5', left: '5 3 2 1' },
  { name: 'octave', keys: [0, 12], right: '1 5', left: '5 1' },
]

test('triads, sevenths, and octaves have the fingers a teacher gives them on every key', () => {
  for (const { name, keys, ...expected } of [...TRIADS, ...WIDER]) {
    for (const [root, key] of KEYS.entries()) {
      const chord = keys.map((semitones) => root + semitones)
      for (const hand of HANDS) {
        assert.deepEqual(
          fingersFor([chord], hand),
          [expected[hand]],
          `${key} ${name} ${hand}`,
        )
      }
    }
  }
})

test('a triad played note by note, up and down again, has the fingers of the chord', () => {
  for (const { name, keys, ...expected } of TRIADS) {
    for (const [root, key] of KEYS.entries()) {
      const [low = 0, middle = 0, high = 0] = keys.map((above) => root + above)
      for (const hand of HANDS) {
        const [first, second, third] = expected[hand].split(' ')
        assert.deepEqual(
          fingersFor([[low], [middle], [high], [middle], [low]], hand),
          [first, second, third, second, first],
          `${key} ${name} ${hand}`,
        )
      }
    }
  }
})

test('a finger the score gives is kept, and the others go on well from it', () => {
  const scale: PlayedKey[] = [60, 62, 64, 65, 67, 69, 71, 72].map((midi) => ({
    midi,
  }))
  const fingersIn = (keys: PlayedKey[]): string =>
    chooseFingers(
      keys.map((key) => ({ keys: [key] })),
      'right',
    ).join('')
  assert.equal(fingersIn(scale), '12312345')
  assert.equal(
    fingersIn(
      scale.map((key) => (key.midi === 65 ? { ...key, finger: 4 } : key)),
    ),
    '12341234',
  )
  // A chord whose fingers can't be reached has only those that are given.
  const crossed = chooseFingers(
    [
      {
        keys: [{ midi: 60, finger: 5 }, { midi: 64, finger: 1 }, { midi: 67 }],
      },
    ],
    'right',
  )
  assert.deepEqual(crossed, [[5, 1, undefined]])
})

test('a run goes on over the thumb with the third finger or the fourth, never the little one', () => {
  const run = [76, 74, 72, 71, 69, 67].map((midi) => ({
    keys: [{ midi, ...(midi === 76 && { finger: 3 as const }) }],
  }))
  assert.equal(chooseFingers(run, 'right').join(''), '321321')
})

test('a finger stays on a key that is held, and leaves it only for what the hand can’t reach with it', () => {
  const held: PlayedKey = { midi: 60, isHeld: true }
  const under = (melody: number[]): Handful[] => [
    { keys: [{ midi: 60 }, { midi: 64 }] },
    ...melody.map((midi) => ({ keys: [held, { midi }] })),
  ]
  const fingers = chooseFingers(under([65, 67, 69, 67]), 'right')
  assert.deepEqual(
    fingers.map(([lowest]) => lowest),
    [1, 1, 1, 1, 1],
  )
  assert.equal(chooseFingers(under([77]), 'right')[1]?.[0], undefined)
})

test('after a rest the hand starts afresh, and need not go on from where it was', () => {
  const phrase = (rest: boolean): Handful[] =>
    [60, 62, 64, 65, 67, 69, 67, 65, 64].map((midi) => ({
      keys: [{ midi }],
      isAfterRest: rest && midi === 69,
    }))
  assert.equal(chooseFingers(phrase(true), 'right').join(''), '123454321')
  assert.equal(chooseFingers(phrase(false), 'right').join(''), '212345432')
})

// The most semitones between two fingers of the right hand going up, by the
// table that the reaches are from. A pair nearer than the least crosses
// farther than it can.
const REACHES: Record<string, [least: number, most: number]> = {
  '12': [-5, 10],
  '13': [-4, 12],
  '14': [-3, 14],
  '15': [-1, 15],
  '23': [1, 5],
  '24': [1, 7],
  '25': [2, 10],
  '34': [1, 4],
  '35': [1, 7],
  '45': [1, 5],
}

function reaches(from: number, to: number, distance: number): boolean {
  if (from > to) return reaches(to, from, -distance)
  const [least, most] = REACHES[`${from}${to}`] ?? [0, 0]
  return distance >= least && distance <= most
}

// Every choice of so many fingers in order, from the thumb.
function choicesOf(count: number, from = 1): number[][] {
  if (count === 0) return [[]]
  return [1, 2, 3, 4, 5]
    .filter((finger) => finger >= from)
    .flatMap((finger) =>
      choicesOf(count - 1, finger + 1).map((others) => [finger, ...others]),
    )
}

function isReachable(keys: number[], fingers: number[]): boolean {
  return keys.every((key, index) =>
    keys
      .slice(0, index)
      .every((near, before) =>
        reaches(fingers[before] ?? 0, fingers[index] ?? 0, key - near),
      ),
  )
}

// Made numbers that are the same at each run, from 0 up to a limit.
function madeNumbers(): (limit: number) => number {
  let last = 1
  return (limit) => {
    last = (last * 48271) % 2147483647
    return last % limit
  }
}

test('no chord among many has a finger past its reach, and one has none only where no hand reaches it', () => {
  const next = madeNumbers()
  let withNone = 0
  for (let made = 0; made < 20000; made += 1) {
    const widest = 5 + next(14)
    const keys = [
      ...new Set(Array.from({ length: 1 + next(6) }, () => next(widest))),
    ].toSorted((a, b) => a - b)
    const canReach = choicesOf(keys.length).some((fingers) =>
      isReachable(keys, fingers),
    )
    const [found = []] = chooseFingers(
      [{ keys: keys.map((key) => ({ midi: MIDDLE_C + key })) }],
      'right',
    )
    const fingers = found.map((finger) => finger ?? 0)
    if (canReach) assert.ok(isReachable(keys, fingers), `${keys}: ${fingers}`)
    else {
      withNone += 1
      assert.ok(fingers.every((finger) => finger === 0))
    }
  }
  assert.ok(withNone > 1000)
})

test('no line among many goes farther from one finger to another than they reach', () => {
  const next = madeNumbers()
  for (let made = 0; made < 1000; made += 1) {
    const hand = made % 2 === 0 ? 'right' : 'left'
    const widest = 1 + next(12)
    let midi = MIDDLE_C
    const line = Array.from({ length: 24 }, () => {
      midi += next(2 * widest + 1) - widest
      return midi
    })
    const fingers = fingersFor(
      line.map((key) => [key - MIDDLE_C]),
      hand,
    ).map(Number)
    for (const [index, finger] of fingers.entries()) {
      const before = fingers[index - 1]
      const up = (line[index] ?? 0) - (line[index - 1] ?? 0)
      if (!before || before === finger) continue
      assert.ok(
        up === 0 || reaches(before, finger, hand === 'right' ? up : -up),
        `${line}: ${fingers}`,
      )
    }
  }
})
