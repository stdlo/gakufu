import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { produce } from 'immer'
import {
  clefAt,
  deleteMeasures,
  holdMeasure,
  insertMeasures,
  lineBreaksOf,
  lineStarts,
  measureMetaAt,
  newScore,
  odeToJoy,
  performScore,
  setClef,
  setKey,
  setLineBreaks,
  setMeasureMeta,
  setPickup,
  setTime,
  shortenHold,
  toggleHairpin,
  toggleLineStart,
  toggleOctaveLine,
  togglePedal,
  voiceAt,
  writeEvents,
  type Event,
  type EventRef,
  type MeasureMeta,
  type Score,
} from '../src/index.ts'
import { numbersFrom } from './numbers.ts'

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

// The clefs of a piano's upper staff: each measure's at its start, then its
// changes.
function upperClefs(score: Score) {
  return score.parts[0]?.staves[0]?.measures.map((measure) => [
    measure.clef,
    ...(measure.clefChanges ?? []).map(({ at, clef }) => `${clef} at ${at}`),
  ])
}

const UPPER = { part: 0, staff: 0 }

test('a clef set inside a measure reaches from there to the next change', () => {
  const later = setClef(waltz(4), { ...UPPER, measure: 3 }, 'treble8va')
  const score = setClef(later, { ...UPPER, measure: 1 }, 'bass', 6720)
  assert.deepEqual(upperClefs(score), [
    ['treble'],
    ['treble', 'bass at 6720'],
    ['bass'],
    ['treble8va'],
  ])
})

test('a clef set before a change in its measure reaches only to that change', () => {
  const changed = setClef(waltz(2), { ...UPPER, measure: 0 }, 'bass', 13440)
  const score = setClef(changed, { ...UPPER, measure: 0 }, 'treble8vb', 6720)
  assert.deepEqual(upperClefs(score), [
    ['treble', 'treble8vb at 6720', 'bass at 13440'],
    ['bass'],
  ])
})

test('setting the clef from before a change takes the change out', () => {
  const changed = setClef(waltz(3), { ...UPPER, measure: 1 }, 'bass', 6720)
  const score = setClef(changed, { ...UPPER, measure: 1 }, 'treble', 6720)
  assert.deepEqual(score, waltz(3))
})

test('a clef is read at the time a note starts, whatever its voice', () => {
  const score = setClef(waltz(1), { ...UPPER, measure: 0 }, 'bass', 6720)
  const measure = score.parts[0]?.staves[0]?.measures[0]
  assert.ok(measure)
  assert.deepEqual(
    [0, 6719, 6720, 13440].map((tick) => clefAt(measure, tick)),
    ['treble', 'treble', 'bass', 'bass'],
  )
})

test('measures added after a change of clef go on in the new clef', () => {
  const changed = setClef(waltz(1), { ...UPPER, measure: 0 }, 'bass', 6720)
  assert.deepEqual(upperClefs(insertMeasures(changed, 1, 1)), [
    ['treble', 'bass at 6720'],
    ['bass'],
  ])
})

test('a measure added before the first is in the clef the first starts in, not the one it ends in', () => {
  const changed = setClef(waltz(1), { ...UPPER, measure: 0 }, 'bass', 6720)
  assert.deepEqual(upperClefs(insertMeasures(changed, 0, 1)), [
    ['treble'],
    ['treble', 'bass at 6720'],
  ])
})

test('a pickup cut back to its notes loses the clef changes after them', () => {
  const noted = writeEvents(
    waltz(2),
    { ...UPPER, measure: 0, voice: 0, tick: 0 },
    [
      {
        duration: { base: 'quarter', dots: 0 },
        notes: [{ step: 'C', alter: 0, octave: 5 }],
      },
    ],
  ).score
  const changed = setClef(
    setClef(noted, { ...UPPER, measure: 0 }, 'bass', 6720),
    { ...UPPER, measure: 1 },
    'bass',
  )
  assert.deepEqual(upperClefs(setPickup(changed, 0, true)), [
    ['treble'],
    ['bass'],
  ])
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

test('a deleted measure leaves its speed to the next one, its jump to the one before, and a "rit." that was over to none', () => {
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
    // Allegro's own number, as the words over the measure are the "rit.".
    tempo: 144,
    tempoWords: 'rit.',
    jump: 'dc',
    segno: true,
  })
  const [first, second] = deleteMeasures(marked, 1, 1).measures
  assert.deepEqual(first, {
    ...waltz(1).measures[0],
    tempoWords: 'Allegro',
    jump: 'dc',
  })
  assert.deepEqual(second, { ...waltz(3).measures[2], segno: true })
  const carried = deleteMeasures(
    setMeasureMeta(marked, 1, { tempoWords: undefined }),
    0,
    1,
  )
  assert.equal(carried.measures[0]?.tempoWords, 'Allegro')
})

// Whole notes with these marks on their measures, and what is played: each
// measure by its number in `marks`, with the tempo it starts at.
function played(marks: Partial<MeasureMeta>[], gone?: [number, number]) {
  const score = produce(waltz(marks.length), (draft) => {
    marks.forEach((mark, index) => {
      Object.assign(measureMetaAt(draft, index), mark)
    })
  })
  const [from, count] = gone ?? [0, 0]
  const left = gone ? deleteMeasures(score, from, count) : score
  return performScore(left).measures.map(({ measure, tempo }) => [
    (gone && measure >= from ? measure + count : measure) + 1,
    Math.round(tempo),
  ])
}

test('what is left when a measure is deleted keeps the speed it had', () => {
  const speeds = (
    marks: Partial<MeasureMeta>[],
    gone: [number, number],
  ): number[] => played(marks, gone).map(([, tempo = 0]) => tempo)
  // Without the Allegro the "rit." slows from its 144 all the same.
  assert.deepEqual(
    speeds(
      [{ tempo: 60 }, { tempoWords: 'Allegro' }, { tempoWords: 'rit.' }, {}],
      [1, 1],
    ),
    [60, 144, 126],
  )
  // A "rit." goes on in what is left of the measures under it.
  assert.deepEqual(
    speeds([{ tempo: 80 }, { tempoWords: 'rit.' }, {}, {}], [1, 1]),
    [80, 80, 70],
  )
  // Nothing brings back the "rit." that an "a tempo" ended.
  assert.deepEqual(
    speeds(
      [{ tempo: 80 }, { tempoWords: 'rit.' }, { tempoWords: 'a tempo' }, {}],
      [2, 1],
    ),
    [80, 80, 80],
  )
  assert.deepEqual(
    speeds(
      [{ tempo: 80 }, { tempoWords: 'rit.' }, { tempoWords: 'a tempo' }, {}],
      [1, 2],
    ),
    [80, 80],
  )
  assert.deepEqual(
    speeds([{ tempo: 72, tempoWords: 'Con moto' }, {}, {}], [0, 1]),
    [72, 72],
  )
})

test('what is left when a measure with a sign of a jump is deleted is played in the order it was', () => {
  const numbers = (marks: Partial<MeasureMeta>[], gone?: [number, number]) =>
    played(marks, gone).map(([number]) => number)
  const alFine = [{}, { fine: true }, {}, { jump: 'dcAlFine' as const }]
  assert.deepEqual(numbers(alFine), [1, 2, 3, 4, 1, 2])
  assert.deepEqual(numbers(alFine, [1, 1]), [1, 3, 4, 1])
  assert.deepEqual(numbers(alFine, [3, 1]), [1, 2, 3, 1, 2])
  const alCoda = [
    {},
    { segno: true },
    { toCoda: true },
    { jump: 'dsAlCoda' as const },
    { coda: true },
    {},
  ]
  assert.deepEqual(numbers(alCoda), [1, 2, 3, 4, 2, 3, 5, 6])
  assert.deepEqual(numbers(alCoda, [1, 1]), [1, 3, 4, 3, 5, 6])
  assert.deepEqual(numbers(alCoda, [2, 1]), [1, 2, 4, 2, 5, 6])
  assert.deepEqual(numbers(alCoda, [4, 1]), [1, 2, 3, 4, 2, 3, 6])
  // All that was played again is gone, and the jump with it.
  assert.deepEqual(numbers(alCoda, [1, 3]), [1, 5, 6])
  assert.deepEqual(numbers(alFine, [0, 2]), [3, 4])
})

test('a hairpin and a pedal that ran into deleted measures end where those began', () => {
  const note: Event = {
    duration: { base: 'whole', dots: 0 },
    notes: [{ step: 'C', alter: 0, octave: 4 }],
  }
  const held = writeEvents(
    newScore({
      id: 'held',
      title: 'Held',
      instrument: 'piano',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 3,
    }),
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [note, note, note],
  ).score
  const at = (measure: number): EventRef => ({
    part: 0,
    staff: 0,
    measure,
    voice: 0,
    event: 0,
  })
  const marked = togglePedal(
    toggleHairpin(held, at(0), at(2), 'crescendo'),
    at(0),
    at(1),
  )
  const marksOf = (score: Score) =>
    (score.parts[0]?.staves[0]?.measures ?? []).map(({ voices }) => {
      const { hairpinStart, hairpinEnd, pedalStart, pedalEnd } =
        voices[0]?.events[0] ?? {}
      return [hairpinStart, hairpinEnd, pedalStart, pedalEnd]
    })
  const no = undefined
  assert.deepEqual(marksOf(deleteMeasures(marked, 1, 1)), [
    ['crescendo', no, true, true],
    [no, true, no, no],
  ])
  assert.deepEqual(marksOf(deleteMeasures(marked, 2, 1)), [
    ['crescendo', no, true, no],
    [no, true, no, true],
  ])
  assert.deepEqual(marksOf(deleteMeasures(marked, 0, 1)), [
    ['crescendo', no, true, true],
    [no, true, no, no],
  ])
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

describe('a chord held for more measures', () => {
  // A strum of A minor for a measure of 3/4, with all that a strum may have.
  const STRUM: Event = {
    duration: { base: 'half', dots: 1 },
    notes: [
      { step: 'A', alter: 0, octave: 3, string: 3, fret: 2, finger: 3 },
      { step: 'E', alter: 0, octave: 4, string: 1, fret: 0 },
    ],
    chordSymbol: 'Am',
    dynamic: 'p',
    fermata: true,
    lyrics: [{ verse: 1, text: 'over the' }],
  }
  const HELD: Event = {
    duration: { base: 'half', dots: 1 },
    notes: [
      { step: 'A', alter: 0, octave: 3, string: 3, fret: 2 },
      { step: 'E', alter: 0, octave: 4, string: 1, fret: 0 },
    ],
    chordSymbol: 'Am',
  }
  const QUARTER = { base: 'quarter', dots: 0 } as const

  function upper(score: Score, measure: number): Event[] {
    return voiceAt(score, { part: 0, staff: 0, measure, voice: 0 }).events
  }

  // The score with other events in a measure of its upper staff.
  function withEvents(score: Score, measure: number, events: Event[]): Score {
    return produce(score, (draft) => {
      const voice = draft.parts[0]?.staves[0]?.measures[measure]?.voices[0]
      if (voice) voice.events = structuredClone(events)
    })
  }

  const chorded = withEvents(waltz(3), 0, [STRUM])

  test('is struck again in a measure after it, with no words, fermata, fingers, or dynamic', () => {
    const longer = holdMeasure(chorded, 0)
    assert.equal(longer.measures.length, 4)
    assert.deepEqual(upper(longer, 0), [STRUM])
    assert.deepEqual(upper(longer, 1), [HELD])
    assert.deepEqual(longer.parts[0]?.staves[1]?.measures[1], {
      clef: 'bass',
      voices: [
        {
          events: [
            { duration: QUARTER, notes: [] },
            { duration: QUARTER, notes: [] },
            { duration: QUARTER, notes: [] },
          ],
        },
      ],
    })
  })

  test('stays under its octave line, a line after it stays over its own notes, and both are as they were once it is held for one less', () => {
    const upperStaff = { part: 0, staff: 0 }
    const over = (score: Score, measure: number, kind: '8va' | '8vb') =>
      toggleOctaveLine(
        score,
        upperStaff,
        { from: { measure, tick: 0 }, to: { measure: measure + 1, tick: 0 } },
        kind,
      )
    const both = withEvents(chorded, 1, [HELD])
    const lined = over(over(both, 0, '8va'), 1, '8vb')
    const longer = holdMeasure(lined, 0)
    assert.deepEqual(longer.parts[0]?.staves[0]?.octaveLines, [
      {
        kind: '8va',
        from: { measure: 0, tick: 0 },
        to: { measure: 2, tick: 0 },
      },
      {
        kind: '8vb',
        from: { measure: 2, tick: 0 },
        to: { measure: 3, tick: 0 },
      },
    ])
    assert.deepEqual(
      shortenHold(longer, 0).parts[0]?.staves[0]?.octaveLines,
      lined.parts[0]?.staves[0]?.octaveLines,
    )
  })

  test('as a name over rests has the name once more, and none of its words', () => {
    const named = withEvents(waltz(2), 0, [
      {
        duration: QUARTER,
        notes: [],
        chordSymbol: 'G',
        lyrics: [{ verse: 1, text: 'so' }],
      },
      {
        duration: { base: 'half', dots: 0 },
        notes: [],
        lyrics: [{ verse: 1, text: 'long' }],
      },
    ])
    assert.deepEqual(upper(holdMeasure(named, 0), 1), [
      { duration: QUARTER, notes: [], chordSymbol: 'G' },
      { duration: QUARTER, notes: [] },
      { duration: QUARTER, notes: [] },
    ])
    assert.deepEqual(shortenHold(holdMeasure(named, 0), 0), named)
  })

  test('is held for one less from its first measure and from its last, and its words are kept', () => {
    const longer = withEvents(holdMeasure(chorded, 0), 1, [
      { ...HELD, lyrics: [{ verse: 1, text: 'hills', hyphenAfter: true }] },
    ])
    const words = [{ verse: 1, text: 'over the hills', hyphenAfter: true }]
    for (const measure of [0, 1]) {
      const shorter = shortenHold(longer, measure)
      assert.equal(shorter.measures.length, 3)
      assert.deepEqual(upper(shorter, 0)[0]?.lyrics, words)
    }
  })

  // Each line is the signs, the measure held, counted from one, the signs
  // then, and the measures as they are played.
  for (const [name, signs, at, then, played] of [
    ['a repeat', '|:. .:| .', 2, '|:. . .:| .', '1 2 3 1 2 3 4'],
    ['a repeat of one measure', '|:.:| .', 1, '|:. .:| .', '1 2 1 2 3'],
    ['a first ending', '|:. 1:| 2 .', 2, '|:. 1 1:| 2 .', '1 2 3 1 4 5'],
    ['a second ending', '|:. 1:| 2 .', 3, '|:. 1:| 2 2 .', '1 2 1 3 4 5'],
    [
      'the music before a first ending',
      '|:. 1:| 2 .',
      1,
      '|:. . 1:| 2 .',
      '1 2 3 1 2 4 5',
    ],
  ] as const) {
    test(`stays inside ${name}, and is as it was once held for one less`, () => {
      const score = withEvents(signed(signs), at - 1, [STRUM])
      const longer = holdMeasure(score, at - 1)
      assert.equal(signsOf(longer), then)
      assert.equal(
        performScore(longer)
          .measures.map(({ measure }) => measure + 1)
          .join(' '),
        played,
      )
      assert.equal(signsOf(shortenHold(longer, at - 1)), signs)
    })
  }

  test('is before a Fine, a To Coda, and a jump back, and after a segno, a coda sign, and a tempo', () => {
    const score = produce(chorded, (draft) => {
      Object.assign(draft.measures[0] ?? {}, {
        segno: true,
        coda: true,
        tempo: 90,
        fine: true,
        toCoda: true,
        jump: 'dc',
      })
    })
    const time = { beats: 3, beatType: 4 }
    const key = { fifths: -1, mode: 'major' }
    assert.deepEqual(holdMeasure(score, 0).measures.slice(0, 2), [
      { time, key, segno: true, coda: true, tempo: 90 },
      { time, key, fine: true, toCoda: true, jump: 'dc' },
    ])
  })

  test('is not made of a melody, two chords, notes in another part of the measure, or a pickup', () => {
    const [low] = STRUM.notes
    assert.ok(low)
    const note: Event = { duration: { base: 'half', dots: 1 }, notes: [low] }
    const pickup = produce(chorded, (draft) => {
      if (draft.measures[0]) draft.measures[0].pickup = true
    })
    const both = produce(chorded, (draft) => {
      const voice = draft.parts[0]?.staves[1]?.measures[0]?.voices[0]
      if (voice) voice.events = [structuredClone(note)]
    })
    const two = withEvents(waltz(1), 0, [
      { duration: QUARTER, notes: [], chordSymbol: 'G' },
      { duration: { base: 'half', dots: 0 }, notes: [], chordSymbol: 'C' },
    ])
    const others = [
      withEvents(waltz(1), 0, [note]),
      two,
      both,
      pickup,
      waltz(1),
    ]
    for (const score of others) assert.equal(holdMeasure(score, 0), score)
  })

  test('is never taken from a melody that repeats itself, nor from another chord', () => {
    const [low] = STRUM.notes
    assert.ok(low)
    const beat: Event = { duration: QUARTER, notes: [low] }
    const melody = withEvents(withEvents(waltz(2), 0, [beat, beat, beat]), 1, [
      beat,
      beat,
      beat,
    ])
    const other = withEvents(chorded, 1, [{ ...HELD, chordSymbol: 'C' }])
    for (const score of [melody, other, chorded]) {
      assert.equal(shortenHold(score, 0), score)
      assert.equal(shortenHold(score, 1), score)
    }
  })
})

describe('the octave lines of a staff when measures are added or removed', () => {
  const QUARTER = 6720
  const at = (measure: number, quarter = 0) => ({
    measure,
    tick: quarter * QUARTER,
  })
  // Six measures with an 8va from the second quarter of the second measure
  // up to the barline before the fifth.
  const lined = toggleOctaveLine(
    waltz(6),
    { part: 0, staff: 0 },
    { from: at(1, 1), to: at(4) },
    '8va',
  )
  const lines = (score: Score) => score.parts[0]?.staves[0]?.octaveLines

  test('measures put in before a line move it on with its notes', () => {
    assert.deepEqual(lines(insertMeasures(lined, 1, 2)), [
      { kind: '8va', from: at(3, 1), to: at(6) },
    ])
  })

  test('measures put in under a line are under it, and it ends where it did', () => {
    assert.deepEqual(lines(insertMeasures(lined, 2, 2)), [
      { kind: '8va', from: at(1, 1), to: at(6) },
    ])
  })

  test('measures put in where a line ends, or after it, leave it as it is', () => {
    const same = [{ kind: '8va', from: at(1, 1), to: at(4) }]
    assert.deepEqual(lines(insertMeasures(lined, 4, 2)), same)
    assert.deepEqual(lines(insertMeasures(lined, 6, 1)), same)
  })

  test('a line is shorter by the measures removed from under it, and moves back by those removed before it', () => {
    assert.deepEqual(lines(deleteMeasures(lined, 2, 1)), [
      { kind: '8va', from: at(1, 1), to: at(3) },
    ])
    assert.deepEqual(lines(deleteMeasures(lined, 0, 1)), [
      { kind: '8va', from: at(0, 1), to: at(3) },
    ])
  })

  test('a line whose first measure is removed starts with the next, and one whose last measures are removed ends with the staff', () => {
    assert.deepEqual(lines(deleteMeasures(lined, 1, 1)), [
      { kind: '8va', from: at(1), to: at(3) },
    ])
    assert.deepEqual(lines(deleteMeasures(lined, 3, 3)), [
      { kind: '8va', from: at(1, 1), to: at(3) },
    ])
  })

  test('a line over the last measure ends where it did when a measure is added after it, comes off in one step, and is one with a line put on the new measure', () => {
    const staff = { part: 0, staff: 0 }
    const last = { from: at(5), to: at(5, 3) }
    const ended = toggleOctaveLine(waltz(6), staff, last, '8va')
    assert.deepEqual(lines(ended), [{ kind: '8va', from: at(5), to: at(6) }])
    const longer = insertMeasures(ended, 6, 1)
    assert.deepEqual(lines(longer), lines(ended))
    assert.equal(lines(toggleOctaveLine(longer, staff, last, '8va')), undefined)
    const added = { from: at(6), to: at(6, 3) }
    assert.deepEqual(lines(toggleOctaveLine(longer, staff, added, '8va')), [
      { kind: '8va', from: at(5), to: at(7) },
    ])
  })

  test('a line goes with its measures when all of them are removed', () => {
    const without = deleteMeasures(lined, 1, 3)
    assert.deepEqual(
      without.parts[0]?.staves.map((staff) => 'octaveLines' in staff),
      [false, false],
    )
  })
})

describe('the lines of a score', () => {
  const printed = toggleLineStart(toggleLineStart(waltz(8), 3), 6)

  test('break where they did in print until something else is chosen, and as many measures as fit stand on each where nothing says', () => {
    assert.equal(lineBreaksOf(waltz(8)), 'fit')
    assert.equal(lineStarts(waltz(8)), undefined)
    assert.equal(lineBreaksOf(printed), 'printed')
    assert.deepEqual(lineStarts(printed), [3, 6])
    const fitted = setLineBreaks(printed, 'fit')
    assert.equal(lineStarts(fitted), undefined)
    assert.deepEqual(setLineBreaks(fitted, 'printed'), printed)
  })

  test('break after a number of measures, the pickup not counted', () => {
    assert.deepEqual(lineStarts(setLineBreaks(printed, 3)), [3, 6])
    const pickup = produce(setLineBreaks(waltz(8), 3), (draft) => {
      measureMetaAt(draft, 0).pickup = true
    })
    assert.deepEqual(lineStarts(pickup), [4, 7])
  })

  test('break no more at a measure whose break is taken away, and the first measure takes none', () => {
    assert.deepEqual(lineStarts(toggleLineStart(printed, 3)), [6])
    assert.equal(toggleLineStart(printed, 0), printed)
  })

  test('stay as they were seen after a number of measures when one break is added to them', () => {
    const threes = setLineBreaks(waltz(8), 3)
    assert.deepEqual(lineStarts(toggleLineStart(threes, 5)), [3, 5, 6])
  })

  test('start with the measure after one that is deleted', () => {
    assert.deepEqual(lineStarts(deleteMeasures(printed, 3, 1)), [3, 5])
    assert.deepEqual(lineStarts(deleteMeasures(printed, 0, 3)), [3])
  })
})
