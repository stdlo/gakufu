import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { produce } from 'immer'
import {
  deleteMeasures,
  insertMeasures,
  measureMetaAt,
  newScore,
  odeToJoy,
  setClef,
  setKey,
  setMeasureMeta,
  setTime,
  voiceAt,
  writeEvents,
  type Score,
} from '../src/index.ts'

function waltz(measures: number): Score {
  return newScore({
    id: 'test',
    title: 'Waltz',
    instrument: 'piano',
    key: { fifths: -1, mode: 'major' },
    time: { beats: 3, beatType: 4 },
    measures,
  })
}

test('a new piano score has two staves of rests that fill each measure', () => {
  const score = waltz(4)
  assert.equal(score.measures.length, 4)
  assert.deepEqual(
    score.parts[0]?.staves.map((staff) => staff.measures[0]?.clef),
    ['treble', 'bass'],
  )
  const rests = voiceAt(score, { part: 0, staff: 1, measure: 3, voice: 0 })
  assert.deepEqual(
    rests.events.map((event) => [event.duration.base, event.notes.length]),
    [
      ['quarter', 0],
      ['quarter', 0],
      ['quarter', 0],
    ],
  )
})

test('inserted measures take the time and key of the measure before', () => {
  const changed = setTime(waltz(2), 1, { beats: 4, beatType: 4 })
  const score = insertMeasures(changed, 1, 2)
  assert.deepEqual(
    score.measures.map((meta) => meta.time.beats),
    [3, 3, 3, 4],
  )
  assert.equal(score.parts[0]?.staves[1]?.measures.length, 4)
})

test('deleting every measure leaves one empty measure', () => {
  const score = deleteMeasures(odeToJoy(), 0, 16)
  assert.equal(score.measures.length, 1)
  const left = voiceAt(score, { part: 0, staff: 0, measure: 0, voice: 0 })
  assert.deepEqual(
    left.events.map((event) => [event.duration.base, event.notes.length]),
    [['whole', 0]],
  )
})

test('a new key reaches to the next key change and no further', () => {
  const twoKeys = setKey(waltz(6), 4, { fifths: 2, mode: 'major' })
  const score = setKey(twoKeys, 1, { fifths: 3, mode: 'major' })
  assert.deepEqual(
    score.measures.map((meta) => meta.key.fifths),
    [-1, 3, 3, 3, 2, 2],
  )
})

test('a new clef reaches to the end of its staff and leaves the other', () => {
  const score = setClef(waltz(3), { part: 0, staff: 1, measure: 1 }, 'treble')
  assert.deepEqual(
    score.parts[0]?.staves[1]?.measures.map((measure) => measure.clef),
    ['bass', 'treble', 'treble'],
  )
  assert.deepEqual(
    score.parts[0]?.staves[0]?.measures.map((measure) => measure.clef),
    ['treble', 'treble', 'treble'],
  )
})

test('a new recorder score is for a soprano, on the clef an octave up', () => {
  const part = newScore({
    id: 'test',
    title: 'Tune',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats: 4, beatType: 4 },
    measures: 2,
  }).parts[0]
  assert.deepEqual(part?.recorder, { size: 'soprano', system: 'baroque' })
  assert.deepEqual(
    part?.staves[0]?.measures.map((measure) => measure.clef),
    ['treble8va', 'treble8va'],
  )
})

test('a repeat, an ending, and a tempo are set on a measure and removed', () => {
  const marked = setMeasureMeta(waltz(2), 1, {
    repeatEnd: true,
    ending: [1],
    tempo: 90,
  })
  assert.deepEqual(marked.measures[1], {
    time: { beats: 3, beatType: 4 },
    key: { fifths: -1, mode: 'major' },
    repeatEnd: true,
    ending: [1],
    tempo: 90,
  })
  const cleared = setMeasureMeta(marked, 1, {
    repeatEnd: false,
    ending: undefined,
  })
  assert.deepEqual(cleared.measures[1], {
    time: { beats: 3, beatType: 4 },
    key: { fifths: -1, mode: 'major' },
    tempo: 90,
  })
})

test('a new time signature refills empty measures and leaves notes alone', () => {
  const withNote = writeEvents(
    waltz(2),
    { part: 0, staff: 0, measure: 1, voice: 0, tick: 0 },
    [
      {
        duration: { base: 'half', dots: 0 },
        notes: [{ step: 'C', alter: 0, octave: 5 }],
      },
    ],
  ).score
  const score = setTime(withNote, 0, { beats: 4, beatType: 4 })
  const lengths = (measure: number) =>
    voiceAt(score, { part: 0, staff: 0, measure, voice: 0 }).events.map(
      (event) => event.duration.base,
    )
  assert.deepEqual(lengths(0), ['whole'])
  assert.deepEqual(lengths(1), ['half', 'quarter'])
})

test('deleting the measure that set the tempo keeps the tempo', () => {
  const score = deleteMeasures(odeToJoy(), 0, 1)
  assert.equal(score.measures[0]?.tempo, 108)
})

test('a tempo that goes takes the note it was counted in along', () => {
  const inHalves = produce(waltz(2), (draft) => {
    draft.measures[0] = {
      ...measureMetaAt(waltz(1), 0),
      tempo: 120,
      tempoBeat: { base: 'half', dots: 0 },
    }
  })
  const carried = deleteMeasures(inHalves, 0, 1).measures[0]
  assert.deepEqual(carried?.tempoBeat, { base: 'half', dots: 0 })
  const removed = setMeasureMeta(inHalves, 0, { tempo: undefined })
  assert.deepEqual(removed.measures[0], waltz(1).measures[0])
})

test('setting the time or the key a measure already has changes nothing', () => {
  const score = waltz(2)
  assert.equal(setTime(score, 1, { beats: 3, beatType: 4 }), score)
  assert.equal(setKey(score, 1, { fifths: -1, mode: 'major' }), score)
})

// A score with a measure for each of these signs: '|:' and ':|' for the
// repeat signs, a number for an ending, and '.' for a measure with none.
function signed(signs: string): Score {
  return signs.split(' ').reduce(
    (score, sign, measure) => {
      const ending = /\d/.exec(sign)?.[0]
      return setMeasureMeta(score, measure, {
        repeatStart: sign.startsWith('|:'),
        repeatEnd: sign.endsWith(':|'),
        ending: ending ? [Number(ending)] : undefined,
      })
    },
    waltz(signs.split(' ').length),
  )
}

function signsOf(score: Score): string {
  return score.measures
    .map(
      ({ repeatStart, ending, repeatEnd }) =>
        (repeatStart ? '|:' : '') +
        (ending?.join() ?? '.') +
        (repeatEnd ? ':|' : ''),
    )
    .join(' ')
}

// Each line is what the signs were, the measures deleted, counted from one,
// and what the signs are then.
describe('deleting measures leaves a repeat and its endings as print has them', () => {
  const cases: [string, string, number, number, string][] = [
    ['its first measure', '. |:. . .:| .', 2, 2, '. |:. .:| .'],
    ['its last measure', '. |:. . .:| .', 4, 4, '. |:. .:| .'],
    ['all of it', '. |:. . .:| .', 2, 4, '. .'],
    [
      'the end of one and the start of the next',
      '|:. .:| |:. .:|',
      2,
      3,
      '|:.:| |:.:|',
    ],
    [
      'one of two measures of the first ending',
      '|:. 1 1:| 2 .',
      3,
      3,
      '|:. 1:| 2 .',
    ],
    ['the first ending', '|:. . 1:| 2 .', 3, 3, '|:. .:| . .'],
    ['the second ending', '|:. . 1:| 2 .', 4, 4, '|:. . 1:| 2'],
    [
      'the second ending with nothing after it',
      '|:. . 1:| 2',
      4,
      4,
      '|:. . .:|',
    ],
    [
      'the second ending with a repeat after it',
      '|:. 1:| 2 |:. .:|',
      3,
      3,
      '|:. .:| |:. .:|',
    ],
    ['both endings', '|:. . 1:| 2 .', 3, 4, '|:. .:| .'],
    [
      'the end of the first and the start of the second',
      '|:. 1 1:| 2 2 .',
      3,
      4,
      '|:. 1:| 2 .',
    ],
    ['all before the endings', '. |:. 1:| 2 .', 2, 2, '. . . .'],
    ['the first of three endings', '|:. 1:| 2:| 3 .', 2, 2, '|:. 1:| 2 .'],
    ['the last of three endings', '|:. 1:| 2:| 3 .', 4, 4, '|:. 1:| 2:| 3'],
  ]
  for (const [what, before, from, to, after] of cases) {
    test(what, () => {
      const score = deleteMeasures(signed(before), from - 1, to - from + 1)
      assert.equal(signsOf(score), after)
    })
  }

  test('a repeat with no start sign gets one when music that is played once comes before it', () => {
    // The second repeat went back to the end of the first.
    const score = deleteMeasures(signed('. |:.:| . .:|'), 1, 1)
    assert.equal(signsOf(score), '. |:. .:|')
    const unended = deleteMeasures(signed('|:. 1:| 2 . .:|'), 1, 1)
    assert.equal(signsOf(unended), '|:.:| . |:. .:|')
  })
})

test('measures put in among the endings of a repeat are under an ending too', () => {
  const inserted = (at: number) =>
    signsOf(insertMeasures(signed('|:. 1 1:| 2 .'), at, 1))
  assert.equal(inserted(0), '. |:. 1 1:| 2 .')
  assert.equal(inserted(1), '|:. . 1 1:| 2 .')
  assert.equal(inserted(2), '|:. 1 1 1:| 2 .')
  assert.equal(inserted(3), '|:. 1 1:| 2 2 .')
  assert.equal(inserted(4), '|:. 1 1:| 2 . .')
})
