import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  deleteMeasures,
  dropStaleCompared,
  insertMeasures,
  isCompared,
  joinCompared,
  odeToJoy,
  setClef,
  setCompared,
  setFinger,
  setKey,
  setMeasureMeta,
  setTime,
  shiftSteps,
  toggleLineStart,
  toggleOctaveLine,
  toggleSlur,
  withComparedOf,
  type Score,
} from '../src/index.ts'

const TWO = { part: 0, staff: 0, measure: 2, voice: 0, event: 0 }

// Which measures are ticked, counted from 0.
function ticked(score: Score): number[] {
  return score.measures.flatMap((_, measure) =>
    isCompared(score, measure) ? [measure] : [],
  )
}

// Ode to Joy as if it was read from a page, with these measures ticked.
function read(...measures: number[]): Score {
  const score = odeToJoy()
  const metas = score.measures.map((meta, recognized) => ({
    ...meta,
    recognized,
  }))
  return setCompared({ ...score, measures: metas }, measures, true)
}

test('a measure is compared once it is ticked, and not once its tick is taken off', () => {
  const score = read(1, 2, 3)
  assert.deepEqual(ticked(score), [1, 2, 3])
  assert.deepEqual(ticked(setCompared(score, [2], false)), [1, 3])
})

test('a tick from an earlier Gakufu still holds in this one', () => {
  const [first] = read(0).measures
  assert.equal(first?.compared, 3041372823)
})

describe('a measure loses its tick, and no other does,', () => {
  const edits: Record<string, (score: Score) => Score> = {
    'when a note is changed': (score) => shiftSteps(score, [TWO], 1),
    'when a note on its second staff is': (score) =>
      shiftSteps(score, [{ ...TWO, staff: 1 }], 1),
    'when a note has a finger': (score) => setFinger(score, TWO, 0, 3),
    'when a slur is drawn in it': (score) =>
      toggleSlur(score, TWO, { ...TWO, event: 1 }),
    'when an octave line is drawn over it': (score) =>
      toggleOctaveLine(
        score,
        TWO,
        { from: { measure: 2, tick: 0 }, to: { measure: 2, tick: 960 } },
        '8va',
      ),
    'when a repeat ends with it': (score) =>
      setMeasureMeta(score, 2, { repeatEnd: true }),
    'when a rehearsal mark stands over it': (score) =>
      setMeasureMeta(score, 2, { rehearsal: 'A' }),
  }
  for (const [when, edit] of Object.entries(edits)) {
    test(when, () => {
      const score = read(1, 2, 3)
      const changed = dropStaleCompared(score, edit(score))
      assert.deepEqual(ticked(changed), [1, 3])
      assert.equal(changed.measures[2]?.compared, undefined)
    })
  }
})

test('a new key or clef takes the ticks off from where it is on, since every accidental or note there is written anew', () => {
  const inG = setKey(read(1, 2, 3), 2, { fifths: 1, mode: 'major' })
  assert.deepEqual(ticked(inG), [1])
  const inBass = setClef(read(1, 2, 3), TWO, 'bass')
  assert.deepEqual(ticked(inBass), [1])
})

test('a tick stays when the lines are broken elsewhere, and when measures are added or deleted before it', () => {
  assert.deepEqual(ticked(toggleLineStart(read(2), 2)), [2])
  assert.deepEqual(ticked(insertMeasures(read(2, 3), 1, 2)), [4, 5])
  assert.deepEqual(ticked(deleteMeasures(read(2, 3), 1, 1)), [1, 2])
})

test('a new time signature takes the tick off the one measure it is printed at', () => {
  const inTwo = setTime(read(1, 2, 3), 2, { beats: 2, beatType: 4 })
  assert.deepEqual(ticked(inTwo), [1, 3])
})

test('a measure that is being compared keeps its tick as it is mended, and not where others are changed with it', () => {
  const score = read(1, 2)
  const mended = shiftSteps(score, [TWO], 1)
  assert.deepEqual(ticked(dropStaleCompared(score, mended, 2)), [1, 2])
  assert.deepEqual(ticked(dropStaleCompared(score, mended, 1)), [1])
  const both = shiftSteps(mended, [{ ...TWO, measure: 1 }], 1)
  assert.deepEqual(ticked(dropStaleCompared(score, both, 2)), [])
  const inG = setKey(score, 2, { fifths: 1, mode: 'major' })
  assert.deepEqual(ticked(dropStaleCompared(score, inG, 2)), [1])
})

test('a score taken back to before an edit has the ticks set and taken off since then, but none on what the edit changed', () => {
  const before = read(1, 5)
  const edited = dropStaleCompared(before, shiftSteps(before, [TWO], 1))
  const now = setCompared(setCompared(edited, [2, 3], true), [5], false)
  assert.deepEqual(ticked(withComparedOf(before, now)), [1, 3])
})

describe('two versions of a score that were set apart', () => {
  const base = read(1, 2)
  const joined = (ours: Score, theirs: Score, known?: Score) => {
    const score = joinCompared(ours, theirs, known)
    return score && ticked(score)
  }

  test('have the ticks of both, and none that one of them took off', () => {
    const ours = setCompared(setCompared(base, [5], true), [1], false)
    const theirs = setCompared(base, [7], true)
    assert.deepEqual(joined(ours, theirs, base), [2, 5, 7])
    assert.deepEqual(joined(theirs, ours, base), [2, 5, 7])
  })

  test('have every tick either has where it is not known what was ticked before', () => {
    const ours = setCompared(base, [1], false)
    const theirs = setCompared(base, [7], true)
    assert.deepEqual(joined(ours, theirs), [1, 2, 7])
  })

  test('have the music of the one that changed it, and no tick from the other on what was changed', () => {
    const ours = setCompared(base, [6, 7], true)
    const mended = shiftSteps(base, [{ ...TWO, measure: 6 }], 1)
    const theirs = insertMeasures(mended, 0, 1)
    assert.deepEqual(joined(ours, theirs, base), [2, 3, 8])
    assert.deepEqual(joined(theirs, ours, base), [2, 3, 8])
  })

  test('are not made one where both changed the music', () => {
    const ours = shiftSteps(base, [TWO], 1)
    const theirs = shiftSteps(base, [TWO], 2)
    assert.equal(joined(ours, theirs, base), undefined)
    assert.equal(joined(ours, base), undefined)
  })
})
