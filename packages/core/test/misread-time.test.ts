// Time signatures that an import read wrong, from notes written by hand as a
// program that reads pages gives them.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  correctTime,
  misreadTimes,
  unevenMeasures,
  type Score,
} from '../src/index.ts'
import { pageAsRead, type ReadMeasure } from './pageAsRead.ts'

const THREE: ReadMeasure = { right: 'qqq', left: 'h.' }
const FOUR: ReadMeasure = { right: 'hh', left: 'w' }
const in4 = (measure: ReadMeasure): ReadMeasure => ({ ...measure, time: '4/4' })

const notPassed = () => false

// Each time signature found wrong, with the measures it is for, and whether
// all of them agree on it.
function found(score: Score) {
  return misreadTimes(score, notPassed)
    .filter(({ isDoubtful }) => !isDoubtful)
    .map(
      ({ from, end, time, isOfAll }) =>
        `${from} to ${end - 1} ${isOfAll ? 'all' : 'most'} in ` +
        `${time.beats}/${time.beatType}`,
    )
}

function corrected(score: Score): Score {
  return misreadTimes(score, notPassed).reduce(correctTime, score)
}

test('where every measure holds three beats and the signature says 4/4, it is 3/4', () => {
  const score = pageAsRead(in4(THREE), THREE, THREE, THREE)
  assert.deepEqual(found(score), ['0 to 3 all in 3/4'])
  const right = corrected(score)
  assert.deepEqual(unevenMeasures(right), [])
  assert.deepEqual(found(right), [])
  // The first was taken for a pickup, being short of the time that was read.
  assert.deepEqual(
    [score, right].map(({ measures }) => measures[0]?.pickup),
    [true, undefined],
  )
})

test('a measure that is wrong by itself is left to be checked by itself', () => {
  const score = pageAsRead(
    in4(THREE),
    THREE,
    { right: 'qq', left: 'h' },
    THREE,
    THREE,
  )
  assert.deepEqual(found(score), ['0 to 4 most in 3/4'])
  assert.deepEqual(unevenMeasures(corrected(score)), [2])
})

test('a pickup and the last measure, which makes a whole one with it, are not counted against the time', () => {
  const score = pageAsRead(
    { time: '4/4', right: 'q', left: 'q' },
    THREE,
    THREE,
    THREE,
    { right: 'h', left: 'h' },
  )
  assert.deepEqual(found(score), ['0 to 4 all in 3/4'])
  const right = corrected(score)
  assert.equal(right.measures[0]?.pickup, true)
  assert.deepEqual(unevenMeasures(right), [])
})

test('a score that changes time is taken stretch by stretch', () => {
  const score = pageAsRead(
    in4(FOUR),
    FOUR,
    FOUR,
    { ...FOUR, time: '3/4' },
    FOUR,
    FOUR,
    { ...THREE, time: '2/4' },
    THREE,
    THREE,
    in4(FOUR),
  )
  assert.deepEqual(found(score), ['3 to 5 all in 4/4', '6 to 8 all in 3/4'])
  assert.deepEqual(
    corrected(score).measures.map(
      ({ time }) => `${time.beats}/${time.beatType}`,
    ),
    ['4/4', '4/4', '4/4', '4/4', '4/4', '4/4', '3/4', '3/4', '3/4', '4/4'],
  )
})

test('the notes say which of two times as long as one another it is', () => {
  const inSix = [
    { right: '(eee)(eee)', left: 'q.q.' },
    { right: 'q.(eee)', left: 'h.' },
    { right: 'qeqe', left: 'q.q.' },
    { right: 'q.(eee)', left: 'q.q.' },
  ]
  const [first, ...rest] = inSix
  assert.ok(first)
  assert.deepEqual(found(pageAsRead(in4(first), ...rest)), [
    '0 to 3 all in 6/8',
  ])
})

test('a signature is not wrong where two measures, or its first, are right in it, nor where few agree', () => {
  const short = [THREE, THREE, THREE]
  assert.deepEqual(found(pageAsRead(in4(FOUR), ...short, ...short)), [])
  assert.deepEqual(
    found(pageAsRead(in4(THREE), ...short, FOUR, FOUR, ...short)),
    [],
  )
  assert.deepEqual(found(pageAsRead(in4(THREE), THREE)), [])
  assert.deepEqual(
    found(
      pageAsRead(
        in4(THREE),
        THREE,
        THREE,
        { right: 'h', left: 'h' },
        { right: 'qe', left: 'q.' },
        { right: 'q', left: 'q' },
        { right: 'he', left: 'he' },
      ),
    ),
    [],
  )
})

test('measures passed as right stand for the signature', () => {
  const score = pageAsRead(in4(FOUR), FOUR)
  assert.deepEqual(found(score), [])
  const short = pageAsRead(in4(THREE), THREE, THREE, THREE)
  assert.deepEqual(
    misreadTimes(short, (measure) => measure === 1 || measure === 2),
    [],
  )
})

test('measures that are long for groups with no figure say nothing against the signature', () => {
  const sixes = { right: '(ssssss)(ssssss)(ssssss)(ssssss)', left: 'w' }
  assert.deepEqual(
    misreadTimes(pageAsRead(in4(sixes), sixes, sixes), notPassed),
    [],
  )
  // Which of these sixteenths are a group, nothing says.
  const mixed = { right: 'sssssssssssssss q q e', left: 'w' }
  assert.deepEqual(found(pageAsRead(in4(mixed), mixed, mixed)), [])
})

test('sixes of which one starts with a rest say nothing against the signature, and a dotted quarter beside them does', () => {
  const sixes = { right: '(ssssss)(ssssss)(ssssss)(ssssss)' }
  const withRest = { right: 'rs (sssss)(ssssss)(ssssss)(ssssss)' }
  const dotted = { right: '(ssssss)(ssssss)(ssssss) q.' }
  assert.deepEqual(
    misreadTimes(pageAsRead(in4(sixes), withRest, sixes), notPassed),
    [],
  )
  const [doubted] = misreadTimes(
    pageAsRead(in4(sixes), dotted, sixes),
    notPassed,
  )
  assert.equal(doubted?.isDoubtful, true)
})

test('eighths beamed in twos are plain beats, and the signature that has no room for them is wrong', () => {
  const twos = { right: '(ee)(ee)(ee)' }
  assert.deepEqual(found(pageAsRead({ ...twos, time: '2/4' }, twos, twos)), [
    '0 to 2 all in 3/4',
  ])
})

test('three beats of eighths over quarters are 3/4 where 2/4 was read, and not groups', () => {
  const waltz = { right: '(eeeeee)', left: 'qqq' }
  assert.deepEqual(found(pageAsRead({ ...waltz, time: '2/4' }, waltz, waltz)), [
    '0 to 2 all in 3/4',
  ])
})
