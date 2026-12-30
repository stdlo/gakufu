// Groups of six and three that a page prints with no figure over them, from
// notes written by hand as a program that reads pages gives them.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  markUnsure,
  playUnsaidGroups,
  scoreFromFile,
  scoreToFile,
  setClef,
  setPickup,
  staffMeasureAt,
  toggleOctaveLine,
  unevenMeasures,
  unsaidGroupsIn,
  unsureFrom,
  type Score,
} from '../src/index.ts'
import { pageAsRead, writtenIn, type ReadMeasure } from './pageAsRead.ts'

const FULL: ReadMeasure = { time: '4/4', right: 'qqqq', left: 'w' }

// What each measure is offered.
function offered(score: Score) {
  return score.measures.map((_, measure) => unsaidGroupsIn(score, measure))
}

// What the measure after a full one is offered, and what it has once that is
// taken.
function second(measure: ReadMeasure) {
  const score = pageAsRead(FULL, measure)
  const played = playUnsaidGroups(score, [1])
  return { groups: unsaidGroupsIn(score, 1), voices: writtenIn(played, 1) }
}

test('a page of sixteenths beamed by sixes with no 6 is read six to a beat, under a left hand that holds four beats', () => {
  const score = pageAsRead(
    FULL,
    { right: 'rq (ssssss)(ssssss)(ssssss)', left: 'w' },
    { right: '(ssssss)(ssssss)(ssssss)(ssssss)', left: 'qqqq' },
    { right: '(ssssss)(ssssss) h', left: 'hh' },
    { right: 'q (ssssss) q (ssssss)', left: 'q (ee) h' },
    { right: 'h (ssssss) rq', left: 'w' },
    { right: '(ssssss)(ssssss)(ssssss) q', left: 'h.q' },
    { right: 'w', left: 'w' },
  )
  assert.deepEqual(offered(score), [
    undefined,
    'six',
    'six',
    'six',
    'six',
    'six',
    'six',
    undefined,
  ])
  const played = playUnsaidGroups(score, [1, 2, 3, 4, 5, 6])
  assert.deepEqual(unevenMeasures(played), [])
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6].map((measure) => writtenIn(played, measure)),
    [
      ['rq 18×s6', 'w'],
      ['24×s6', '4×q'],
      ['12×s6 h', '2×h'],
      ['q 6×s6 q 6×s6', 'q 2×e h'],
      ['h 6×s6 rq', 'w'],
      ['18×s6 q', 'h. q'],
    ],
  )
})

test('eighths beamed by threes with no 3 are read three to a beat', () => {
  assert.deepEqual(second({ right: '(eee) q (eee) q', left: 'w' }), {
    groups: 'three',
    voices: ['3×e3 q 3×e3 q', 'w'],
  })
})

test('a measure with groups of both is read with both', () => {
  assert.deepEqual(second({ right: '(eee)(ssssss) h', left: 'w' }), {
    groups: 'both',
    voices: ['3×e3 6×s6 h', 'w'],
  })
})

test('where one hand starts its notes under those of the other, the empty time left under a group goes', () => {
  assert.deepEqual(
    second({
      right: 'rq (ssssss)(ssssss)(ssssss)',
      left: 'q q xx q xx q xx',
    }),
    { groups: 'six', voices: ['rq 18×s6', '4×q'] },
  )
  assert.deepEqual(
    second({ right: '(ssssss) q xx h', left: 'q xx (ssssss) h' }),
    { groups: 'six', voices: ['6×s6 q h', 'q 6×s6 h'] },
  )
})

test('only the sixes are played as groups beside plain sixteenths in the same measure', () => {
  assert.deepEqual(
    second({ right: '(ssss)(ssssss)(ssss)(ssssss)', left: 'w' }),
    {
      groups: 'six',
      voices: ['4×s 6×s6 4×s 6×s6', 'w'],
    },
  )
})

test('with no beams in the file, notes alike in a row are groups where the whole measure has no room for them', () => {
  const score = pageAsRead(
    FULL,
    { right: 'rq ssssss ssssss ssssss', left: 'w' },
    { right: 'eeeeeeeeeeee', left: 'q xx q xx q xx q' },
  )
  assert.deepEqual(offered(score), [undefined, 'six', 'three'])
  const played = playUnsaidGroups(score, [1, 2])
  assert.deepEqual(
    [1, 2].map((measure) => writtenIn(played, measure)),
    [
      ['rq 18×s6', 'w'],
      ['12×e3', '4×q'],
    ],
  )
})

test('a part that holds the whole measure says how long it is for the groups of another', () => {
  const row = pageAsRead({ time: '4/4', right: 'rq ssssss ssssss ssssss' })
  const held = pageAsRead({ time: '4/4', right: 'w' })
  const score = { ...row, parts: [...row.parts, ...held.parts] }
  assert.deepEqual(offered(row), [undefined])
  assert.deepEqual(offered(score), ['six'])
})

test('with no beams in the file, notes that may be one too many are no group', () => {
  const score = pageAsRead(
    FULL,
    { right: 'qqq eee', left: 'w' },
    { right: 'eee qqq', left: 'w' },
    { right: 'q eee qq', left: 'hh' },
    { right: 'eeeeee h', left: 'w' },
    { right: 'q ssss q ssssss', left: 'w' },
    { right: 'ssss ssssss h', left: 'w' },
    { right: 'eee ess ssssss ssss', left: 'w' },
  )
  assert.deepEqual(
    offered(score),
    score.measures.map(() => undefined),
  )
})

test('with no beams in the file, notes in a row are no groups where every voice is as long as they are', () => {
  const inTwo = pageAsRead(
    { time: '2/4', right: 'eeeeee', left: 'q re q re' },
    { right: 'eeeeee' },
  )
  assert.deepEqual(offered(inTwo), [undefined, undefined])
})

test('nothing is offered where a group of one hand has no room for the notes of the other, which have none of their own', () => {
  const score = pageAsRead(
    { time: '2/4', right: 'rs (sssss)(ess)', left: 'q (eee)' },
    { right: 'q e q', left: 'q (eee)' },
    { right: '(ee) xx q', left: '(eee) q' },
  )
  assert.deepEqual(offered(score), [undefined, undefined, undefined])
})

test('quarters in a row are no group, since they have no beam to show it', () => {
  const inHalves = pageAsRead({ time: '2/2', right: 'qqq h', left: 'w' })
  assert.deepEqual(offered(inHalves), [undefined])
})

test('groups in both hands, and in both voices of a hand, are played together', () => {
  assert.deepEqual(
    second({ right: '(ssssss)(ssssss) h', left: '(eee)(eee) h' }),
    {
      groups: 'both',
      voices: ['12×s6 h', '6×e3 h'],
    },
  )
  assert.deepEqual(
    second({ right: '(ssssss) q h', under: '(eee) q h', left: 'w' }),
    { groups: 'both', voices: ['6×s6 q h', '3×e3 q h', 'w'] },
  )
  assert.deepEqual(second({ right: 'qqqq', left: 'h (ssssss) q' }), {
    groups: 'six',
    voices: ['4×q', 'h 6×s6 q'],
  })
})

test('a second voice with no groups stays as it is', () => {
  assert.deepEqual(second({ right: '(ssssss) q h', under: 'hh', left: 'w' }), {
    groups: 'six',
    voices: ['6×s6 q h', '2×h', 'w'],
  })
})

test('a group whose beam goes over to the other staff is one group', () => {
  assert.deepEqual(second({ right: "(sss's's's) q h", left: 'xxxxxx q h' }), {
    groups: 'six',
    voices: ['2×s6 re6 rs6 s6 q h', 're6 3×s6 rs6 q h'],
  })
})

test('one beam over two groups is read so only where another voice fills the measure', () => {
  assert.deepEqual(second({ right: '(eeeeee) h', left: 'hh' }), {
    groups: 'three',
    voices: ['6×e3 h', '2×h'],
  })
  assert.equal(second({ right: '(eeeeee) h', left: 'rw' }).groups, undefined)
})

test('the measures on both sides of a repeat are read each by itself', () => {
  const sign = (location: string, direction: string) =>
    `<barline location="${location}"><repeat direction="${direction}"/></barline>`
  const score = pageAsRead(
    { ...FULL, before: sign('left', 'forward') },
    {
      right: '(ssssss) q h',
      left: 'w',
      before: sign('right', 'backward'),
    },
    { right: '(ssssss)(ssssss) h', left: 'w', before: sign('left', 'forward') },
    { right: 'w', left: 'w', before: sign('right', 'backward') },
  )
  assert.deepEqual(offered(score), [undefined, 'six', 'six', undefined])
  const played = playUnsaidGroups(score, [1, 2])
  assert.deepEqual(unevenMeasures(played), [])
  assert.deepEqual(
    played.measures.map(({ repeatStart, repeatEnd }) => [
      repeatStart === true,
      repeatEnd === true,
    ]),
    [
      [true, false],
      [false, true],
      [true, false],
      [false, true],
    ],
  )
})

test('in 6/8, where three eighths to a beat are plain, nothing is offered', () => {
  const score = pageAsRead(
    { time: '6/8', right: '(eee)(eee)', left: 'q.q.' },
    { right: '(eee)(eee)(eee)', left: 'h.' },
    { right: '(ssssss)(ssssss)(ssssss)', left: 'h.' },
    { right: '(eee) e', left: 'h.' },
  )
  assert.deepEqual(offered(score), [undefined, undefined, undefined, undefined])
})

test('a measure that is short, one that groups would leave wrong, and one that adds up are offered nothing', () => {
  const score = pageAsRead(
    FULL,
    { right: '(eee) q', left: 'h.' },
    { right: '(eee) h h', left: 'w' },
    { right: '(ssssss) q h', left: 'q.qh' },
    { right: '(eee)(eee) q', left: 'w' },
    FULL,
  )
  assert.deepEqual(unevenMeasures(score), [1, 2, 3])
  assert.deepEqual(offered(score), [
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ])
})

test('a pickup is offered nothing, since it does not say how long it is to be', () => {
  const score = pageAsRead({ time: '4/4', right: '(ssssss) q h', left: 'w' })
  assert.deepEqual(offered(score), ['six'])
  assert.deepEqual(offered(setPickup(score, 0, true)), [undefined])
})

test('a clef change and an octave line go where their notes go', () => {
  const score = pageAsRead(FULL, { right: '(ssssss) q h', left: 'w' })
  const right = { part: 0, staff: 0, measure: 1 }
  // Both at the quarter, which starts a beat and a half in, and then a beat.
  const marked = toggleOctaveLine(
    setClef(score, right, 'bass', 10080),
    { part: 0, staff: 0 },
    { from: { measure: 1, tick: 10080 }, to: { measure: 1, tick: 16800 } },
    '8va',
  )
  const played = playUnsaidGroups(marked, [1])
  assert.deepEqual(staffMeasureAt(played, right).clefChanges, [
    { at: 6720, clef: 'bass' },
  ])
  assert.deepEqual(played.parts[0]?.staves[0]?.octaveLines, [
    {
      kind: '8va',
      from: { measure: 1, tick: 6720 },
      to: { measure: 1, tick: 13440 },
    },
  ])
})

test('a measure that the import was unsure of still is once its groups are played', () => {
  const at = { part: 0, staff: 0, measure: 1 }
  const score = markUnsure(
    pageAsRead(FULL, { right: '(ssssss) q h', left: 'w' }),
    [at],
    'page',
  )
  assert.equal(
    unsureFrom(staffMeasureAt(playUnsaidGroups(score, [1]), at)),
    'page',
  )
})

test('the groups are still found in a score saved to a file and opened again', () => {
  const score = pageAsRead(FULL, {
    right: '(ssss)(ssssss)(ssss)(ssssss)',
    left: 'w',
  })
  const opened = scoreFromFile(scoreToFile(score), score.id)
  assert.deepEqual(opened, score)
  assert.equal(unsaidGroupsIn(structuredClone(opened), 1), 'six')
})
