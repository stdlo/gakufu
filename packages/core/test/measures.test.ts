import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { produce } from 'immer'
import {
  deleteMeasures,
  insertMeasures,
  measureMetaAt,
  newScore,
  odeToJoy,
  performScore,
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

test('a deleted measure leaves its tempo words to the next one, and takes its "rit." and its jump along', () => {
  const marked = produce(waltz(3), (draft) => {
    Object.assign(measureMetaAt(draft, 0), { tempoWords: 'Allegro' })
    Object.assign(measureMetaAt(draft, 1), {
      tempoWords: 'rit.',
      jump: 'dc',
      segno: true,
    })
  })
  assert.deepEqual(deleteMeasures(marked, 0, 1).measures[0], {
    ...waltz(1).measures[0],
    tempoWords: 'rit.',
    jump: 'dc',
    segno: true,
  })
  const [first, second] = deleteMeasures(marked, 1, 1).measures
  assert.deepEqual(first, { ...waltz(1).measures[0], tempoWords: 'Allegro' })
  assert.deepEqual(second, waltz(3).measures[2])
  const carried = deleteMeasures(
    setMeasureMeta(marked, 1, { tempoWords: undefined }),
    0,
    1,
  )
  assert.equal(carried.measures[0]?.tempoWords, 'Allegro')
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
    ['the second ending with nothing after it', '|:. . 1:| 2', 4, 4, '. . .'],
    [
      'the second ending with a repeat after it',
      '|:. 1:| 2 |:. .:|',
      3,
      3,
      '|:. 1:| |:2 .:|',
    ],
    [
      'music before endings the next repeat starts in',
      '. . 1:| |:2 .:|',
      1,
      1,
      '. 1:| |:2 .:|',
    ],
    [
      'an ending the next repeat starts in',
      '. 1:| |:2 . .:|',
      3,
      3,
      '. 1:| |:2 .:|',
    ],
    ['all but one of three endings', '|:. 1:| 2:| 3', 3, 4, '. .'],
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

test('measures put in before an ending the next repeat starts in are that ending', () => {
  const score = insertMeasures(signed('. 1:| |:2 2 .:|'), 2, 1)
  assert.equal(signsOf(score), '. 1:| 2 |:. . .:|')
})

// Music played once, a repeat, or a repeat with two endings: the measures of
// each, by number. Where the next repeat starts in the second ending, that
// is also the start of the next one's body.
type Passage = { body: number[]; first?: number[]; second?: number[] }

// The same numbers in the same order on every run, each from 0 up to `count`.
function numbersFrom(seed: number): (count: number) => number {
  let state = seed
  return (count) => {
    state = (state * 1664525 + 1013904223) % 2 ** 32
    return Math.floor((state / 2 ** 32) * count)
  }
}

function passagesFrom(pick: (count: number) => number): {
  passages: Passage[]
  signs: string
} {
  const signs: string[] = []
  const add = (sign: string): number => signs.push(sign) - 1
  const passages: Passage[] = []
  let shared: number[] = []
  const wanted = 1 + pick(4)
  while (passages.length < wanted || shared.length > 0) {
    const isPlain = shared.length === 0 && pick(3) === 0
    const body = [...shared]
    for (let more = 1 + pick(3); more > 0; more -= 1) body.push(add('.'))
    shared = []
    if (isPlain) {
      passages.push({ body })
      continue
    }
    const [start = 0] = body
    signs[start] = `|:${signs[start]}`
    if (pick(3) === 0) {
      signs[signs.length - 1] += ':|'
      passages.push({ body, first: [], second: [] })
      continue
    }
    const first = Array.from({ length: 1 + pick(2) }, () => add('1'))
    signs[signs.length - 1] += ':|'
    const second = Array.from({ length: 1 + pick(2) }, () => add('2'))
    if (pick(3) === 0) shared = second
    passages.push({ body, first, second })
  }
  return { passages, signs: signs.join(' ') }
}

function playedOrder(score: Score): number[] {
  return performScore(score).measures.map(({ measure }) => measure)
}

// What is played of the measures left, by their numbers before the change.
function leftInOrder(
  passages: Passage[],
  isLeft: (measure: number) => boolean,
): number[] {
  return passages.flatMap(({ body, first, second }, index) => {
    if (!first || !second) return body.filter(isLeft)
    const next = passages[index + 1]
    const isShared = second.some((measure) => next?.body.includes(measure))
    // The next repeat plays the measures it shares.
    const passes = [
      [...body, ...first],
      isShared ? body : [...body, ...second],
    ].map((pass) => pass.filter(isLeft))
    const isOnlyFirst = first.some(isLeft) && !second.some(isLeft)
    const following = passages
      .slice(index + 1)
      .flatMap((passage) => [
        ...passage.body.map((measure) => ({ measure, isEnding: false })),
        ...(passage.first ?? []).map((measure) => ({
          measure,
          isEnding: passage.body.some(isLeft),
        })),
        ...(passage.second ?? []).map((measure) => ({
          measure,
          isEnding: false,
        })),
      ])
      .filter(({ measure }) => isLeft(measure))
    const canStandIn =
      following.length > 0 && !following[0]?.isEnding && !following[1]?.isEnding
    return isOnlyFirst && !canStandIn ? (passes[0] ?? []) : passes.flat()
  })
}

test('what is left when measures are deleted or put in is played in the order it was', () => {
  for (let seed = 0; seed < 3000; seed += 1) {
    const pick = numbersFrom(seed * 7919)
    const { passages, signs } = passagesFrom(pick)
    const score = signed(signs)
    const length = score.measures.length
    const all = leftInOrder(passages, () => true)
    assert.deepEqual(playedOrder(score), all, signs)

    const from = pick(length)
    // One stays, as a score has at least one measure.
    const count = Math.min(1 + pick(4), length - from, length - 1)
    const deleted = deleteMeasures(score, from, count)
    assert.deepEqual(
      playedOrder(deleted).map((at) => (at < from ? at : at + count)),
      leftInOrder(passages, (at) => at < from || at >= from + count),
      `${signs}, without ${count} from measure ${from + 1}`,
    )

    const at = pick(length + 1)
    const longer = insertMeasures(score, at, 2)
    assert.deepEqual(
      playedOrder(longer)
        .filter((measure) => measure < at || measure >= at + 2)
        .map((measure) => (measure < at ? measure : measure - 2)),
      all,
      `${signs}, with 2 put in before measure ${at + 1}`,
    )
  }
})
