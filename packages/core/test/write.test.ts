import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  deleteEvents,
  eventAt,
  insertEvents,
  newScore,
  setDuration,
  setPickup,
  setTime,
  toggleSlur,
  toggleTie,
  voiceAt,
  writeEvents,
  WriteRefused,
  type Cursor,
  type Duration,
  type DurationBase,
  type Event,
  type Score,
} from '../src/index.ts'

function emptyScore(measures: number, beats = 4, beatType = 4): Score {
  return newScore({
    id: 'test',
    title: 'Test',
    instrument: 'recorder',
    key: { fifths: 0, mode: 'major' },
    time: { beats, beatType },
    measures,
  })
}

function note(base: DurationBase, dots: 0 | 1 = 0, step: 'C' | 'G' = 'C') {
  const event: Event = {
    duration: { base, dots },
    notes: [{ step, alter: 0, octave: 4 }],
  }
  return event
}

const START: Cursor = { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 }

// 'C:quarter' for a note, 'r:half' for a rest, with '.' for a dot, '~'
// for a tie to the next note, and '3' for a triplet.
function describe(score: Score, measure: number, voice = 0): string[] {
  return voiceAt(score, { ...START, measure, voice }).events.map((event) => {
    const name = event.notes.map((n) => n.step).join('') || 'r'
    const tie = event.notes.some((n) => n.tieToNext) ? '~' : ''
    const triplet = event.duration.tuplet ? '3' : ''
    const dots = '.'.repeat(event.duration.dots)
    return `${name}:${event.duration.base}${dots}${triplet}${tie}`
  })
}

test('a note written into an empty measure leaves rests for the remainder', () => {
  const { score, cursor } = writeEvents(emptyScore(1), START, [note('quarter')])
  assert.deepEqual(describe(score, 0), ['C:quarter', 'r:quarter', 'r:half'])
  assert.deepEqual(cursor, { ...START, tick: 6720 })
})

// The rests left after an eighth note typed on a tick of an empty measure,
// before and after it.
test('the rests around a typed note show the beats of its measure', () => {
  const around = (time: [number, number], tick: number) =>
    describe(
      writeEvents(emptyScore(1, ...time), { ...START, tick }, [note('eighth')])
        .score,
      0,
    ).join(' ')
  assert.deepEqual(
    [
      around([4, 4], 0),
      around([4, 4], 6720),
      around([3, 4], 0),
      around([2, 2], 0),
      around([3, 8], 0),
      around([6, 8], 0),
      around([6, 8], 3360),
      around([6, 8], 13440),
      around([9, 8], 0),
      around([12, 8], 0),
      around([5, 8], 0),
    ],
    [
      'C:eighth r:eighth r:quarter r:half',
      'r:quarter C:eighth r:eighth r:half',
      'C:eighth r:eighth r:quarter r:quarter',
      'C:eighth r:eighth r:quarter r:half',
      'C:eighth r:eighth r:eighth',
      'C:eighth r:eighth r:eighth r:quarter.',
      'r:eighth C:eighth r:eighth r:quarter.',
      'r:quarter. r:eighth C:eighth r:eighth',
      'C:eighth r:eighth r:eighth r:quarter. r:quarter.',
      'C:eighth r:eighth r:eighth r:quarter. r:half.',
      'C:eighth r:eighth r:eighth r:eighth r:eighth',
    ],
  )
})

test('rests written before the beats were shown are put right by the next note', () => {
  const score = emptyScore(1, 6, 8)
  const part = score.parts[0]
  if (!part) throw new Error('The score has no part')
  const rests = (['half', 'quarter'] as const).map((base): Event => ({
    duration: { base, dots: 0 },
    notes: [],
  }))
  part.staves = [
    { measures: [{ clef: 'treble', voices: [{ events: rests }] }] },
  ]
  const typed = writeEvents(score, START, [note('eighth')]).score
  assert.deepEqual(describe(typed, 0), [
    'C:eighth',
    'r:eighth',
    'r:eighth',
    'r:quarter.',
  ])
})

test('rests that notes come after stay as they were written', () => {
  const { score } = writeEvents(emptyScore(1), START, [
    note('quarter'),
    { duration: { base: 'eighth', dots: 0 }, notes: [] },
    { duration: { base: 'eighth', dots: 0 }, notes: [] },
    note('half'),
  ])
  const changed = writeEvents(score, START, [note('quarter', 0, 'G')]).score
  assert.deepEqual(describe(changed, 0), [
    'G:quarter',
    'r:eighth',
    'r:eighth',
    'C:half',
  ])
})

test('a deleted note leaves as many rests as it takes to show the beats', () => {
  const started = writeEvents(emptyScore(1, 6, 8), START, [
    note('eighth'),
    note('quarter'),
    note('eighth', 0, 'G'),
    note('quarter'),
  ]).score
  const deleted = deleteEvents(started, [
    { ...START, event: 1 },
    { ...START, event: 3 },
  ])
  assert.deepEqual(describe(deleted, 0), [
    'C:eighth',
    'r:eighth',
    'r:eighth',
    'G:eighth',
    'r:eighth',
    'r:eighth',
  ])
})

test('notes typed one after another fill the measure in order', () => {
  const { score, cursor } = writeEvents(emptyScore(2), START, [
    note('quarter'),
    note('quarter', 0, 'G'),
    note('half'),
  ])
  assert.deepEqual(describe(score, 0), ['C:quarter', 'G:quarter', 'C:half'])
  assert.deepEqual(cursor, { ...START, measure: 1, tick: 0 })
})

test('a note takes the place of what it covers and nothing after it moves', () => {
  const filled = writeEvents(emptyScore(1), START, [
    note('quarter'),
    note('quarter'),
    note('quarter'),
    note('quarter', 0, 'G'),
  ]).score
  const { score } = writeEvents(filled, START, [note('half', 0, 'G')])
  assert.deepEqual(describe(score, 0), ['G:half', 'C:quarter', 'G:quarter'])
})

test('a shorter note leaves a rest where the longer one was', () => {
  const filled = writeEvents(emptyScore(1), START, [note('half')]).score
  const { score } = writeEvents(filled, START, [note('eighth', 0, 'G')])
  assert.deepEqual(describe(score, 0), [
    'G:eighth',
    'r:eighth',
    'r:quarter',
    'r:half',
  ])
})

test('a note that runs past the barline carries on in the next measure, tied', () => {
  const at = { ...START, tick: 20160 }
  const { score, cursor } = writeEvents(emptyScore(2), at, [note('half')])
  assert.deepEqual(describe(score, 0), ['r:half', 'r:quarter', 'C:quarter~'])
  assert.deepEqual(describe(score, 1), ['C:quarter', 'r:quarter', 'r:half'])
  assert.deepEqual(cursor, { ...START, measure: 1, tick: 6720 })
})

test('a note cut by the barline keeps the small notes before it on its first piece', () => {
  const at = { ...START, tick: 20160 }
  const grace = { pitches: [{ step: 'D', alter: 0, octave: 4 } as const] }
  const { score } = writeEvents(emptyScore(2), at, [{ ...note('half'), grace }])
  const pieces = [0, 1].map((measure) =>
    voiceAt(score, { ...START, measure }).events.map((event) => event.grace),
  )
  assert.deepEqual(pieces, [
    [undefined, undefined, grace],
    [undefined, undefined, undefined],
  ])
})

test('a note cut by the barline keeps its ornament on its first piece', () => {
  const at = { ...START, tick: 20160 }
  const ornament = { kind: 'trill', line: true } as const
  const { score } = writeEvents(emptyScore(2), at, [
    { ...note('half'), ornament },
  ])
  const pieces = [0, 1].map((measure) =>
    voiceAt(score, { ...START, measure }).events.map((event) => event.ornament),
  )
  assert.deepEqual(pieces, [
    [undefined, undefined, ornament],
    [undefined, undefined, undefined],
  ])
})

test('a note cut by the barline is spread where it is struck, shaken in every piece, and left by its glissando where it ends', () => {
  const at = { ...START, tick: 20160 }
  const { score } = writeEvents(emptyScore(2), at, [
    {
      ...note('half'),
      arpeggio: 'up',
      tremolo: 2,
      glissando: 'straight',
    },
    note('quarter'),
  ])
  const pieces = [0, 1].map((measure) =>
    voiceAt(score, { ...START, measure })
      .events.filter(({ notes }) => notes.length > 0)
      .map(({ arpeggio, tremolo, glissando }) => [
        arpeggio,
        tremolo,
        glissando,
      ]),
  )
  assert.deepEqual(pieces, [
    [['up', 2, undefined]],
    [
      [undefined, 2, 'straight'],
      [undefined, undefined, undefined],
    ],
  ])
})

test('a note cut by the barline has its words at its first piece', () => {
  const at = { ...START, tick: 20160 }
  const { score } = writeEvents(emptyScore(2), at, [
    { ...note('half'), words: 'dolce', wordsBelow: true },
  ])
  const pieces = [0, 1].map((measure) =>
    voiceAt(score, { ...START, measure })
      .events.filter(({ notes }) => notes.length > 0)
      .map(({ words, wordsBelow }) => [words, wordsBelow]),
  )
  assert.deepEqual(pieces, [[['dolce', true]], [[undefined, undefined]]])
})

test('a note cut by the barline has its breath mark after its last piece', () => {
  const at = { ...START, tick: 20160 }
  const { score } = writeEvents(emptyScore(2), at, [
    { ...note('half'), breakAfter: 'breath' },
  ])
  const pieces = [0, 1].map((measure) =>
    voiceAt(score, { ...START, measure })
      .events.filter(({ notes }) => notes.length > 0)
      .map(({ breakAfter }) => breakAfter),
  )
  assert.deepEqual(pieces, [[undefined], ['breath']])
})

test('writing past the last measure adds a measure with the same time', () => {
  const at = { ...START, tick: 13440 }
  const { score } = writeEvents(emptyScore(1, 3), at, [note('half')])
  assert.equal(score.measures.length, 2)
  assert.deepEqual(score.measures[1], score.measures[0])
  assert.deepEqual(describe(score, 0), ['r:quarter', 'r:quarter', 'C:quarter~'])
  assert.deepEqual(describe(score, 1), ['C:quarter', 'r:quarter', 'r:quarter'])
})

test('the cursor waits at the end of the last measure without adding one', () => {
  const { score, cursor } = writeEvents(emptyScore(1), START, [note('whole')])
  assert.equal(score.measures.length, 1)
  assert.deepEqual(cursor, { ...START, tick: 26880 })
})

test('a tied note keeps its lyric on its first piece only', () => {
  const sung: Event = { ...note('half'), lyrics: [{ verse: 1, text: 'la' }] }
  const at = { ...START, tick: 20160 }
  const { score } = writeEvents(emptyScore(2), at, [sung])
  const first = voiceAt(score, START).events[2]
  const second = voiceAt(score, { ...START, measure: 1 }).events[0]
  assert.deepEqual(first?.lyrics, [{ verse: 1, text: 'la' }])
  assert.equal(second?.lyrics, undefined)
})

test('a triplet group written whole can have each rest replaced in turn', () => {
  const triplet: Duration = {
    base: 'eighth',
    dots: 0,
    tuplet: { actual: 3, normal: 2 },
  }
  const group: Event[] = [
    { duration: triplet, notes: [{ step: 'C', alter: 0, octave: 4 }] },
    { duration: triplet, notes: [] },
    { duration: triplet, notes: [] },
  ]
  const started = writeEvents(emptyScore(1), START, group).score
  assert.deepEqual(describe(started, 0), [
    'C:eighth3',
    'r:eighth3',
    'r:eighth3',
    'r:quarter',
    'r:half',
  ])
  const second = { ...START, tick: 2240 }
  const { score } = writeEvents(started, second, [
    { duration: triplet, notes: [{ step: 'G', alter: 0, octave: 4 }] },
  ])
  assert.deepEqual(describe(score, 0), [
    'C:eighth3',
    'G:eighth3',
    'r:eighth3',
    'r:quarter',
    'r:half',
  ])
})

test('a plain note written over part of a triplet dissolves the triplet', () => {
  const triplet: Duration = {
    base: 'eighth',
    dots: 0,
    tuplet: { actual: 3, normal: 2 },
  }
  const pitch = { step: 'C', alter: 0, octave: 4 } as const
  const started = writeEvents(emptyScore(1), START, [
    { duration: triplet, notes: [pitch] },
    { duration: triplet, notes: [pitch] },
    { duration: triplet, notes: [pitch] },
  ]).score
  const { score } = writeEvents(started, START, [note('16th', 0, 'G')])
  assert.deepEqual(describe(score, 0), [
    'G:16th',
    'r:16th',
    'r:eighth',
    'r:quarter',
    'r:half',
  ])
})

test('a second voice gets rests before and after its first note', () => {
  const at = { ...START, voice: 1, tick: 13440 }
  const { score } = writeEvents(emptyScore(1), at, [note('quarter')])
  assert.deepEqual(describe(score, 0, 1), ['r:half', 'C:quarter', 'r:quarter'])
  assert.deepEqual(describe(score, 0, 0), ['r:whole'])
})

test('a cursor inside a note is refused', () => {
  const filled = writeEvents(emptyScore(1), START, [note('half')]).score
  const at = { ...START, tick: 6720 }
  assert.throws(() => writeEvents(filled, at, [note('quarter')]), {
    name: 'RangeError',
  })
})

test('writing returns a new score and leaves the old one as it was', () => {
  const before = emptyScore(2)
  const { score } = writeEvents(before, START, [note('quarter')])
  assert.deepEqual(describe(before, 0), ['r:whole'])
  // The untouched measure is the same object, so nothing redraws it.
  assert.equal(
    score.parts[0]?.staves[0]?.measures[1],
    before.parts[0]?.staves[0]?.measures[1],
  )
})

const TRIPLET_EIGHTH: Duration = {
  base: 'eighth',
  dots: 0,
  tuplet: { actual: 3, normal: 2 },
}

function tripletGroup(): Event[] {
  return [
    { duration: TRIPLET_EIGHTH, notes: [{ step: 'G', alter: 0, octave: 4 }] },
    { duration: TRIPLET_EIGHTH, notes: [] },
    { duration: TRIPLET_EIGHTH, notes: [] },
  ]
}

test('a length that does not fit its tuplet is refused, and nothing moves', () => {
  const started = writeEvents(emptyScore(1), START, [
    ...tripletGroup(),
    note('quarter'),
  ]).score
  const secondSlot = { ...START, tick: 2240 }
  assert.throws(
    () => writeEvents(started, secondSlot, [note('eighth')]),
    WriteRefused,
  )
  assert.deepEqual(describe(started, 0), [
    'G:eighth3',
    'r:eighth3',
    'r:eighth3',
    'C:quarter',
    'r:half',
  ])
})

test('a longer tuplet note takes two slots of its group exactly', () => {
  const started = writeEvents(emptyScore(1), START, tripletGroup()).score
  const tripletQuarter: Event = {
    duration: { ...TRIPLET_EIGHTH, base: 'quarter' },
    notes: [{ step: 'C', alter: 0, octave: 4 }],
  }
  const { score } = writeEvents(started, { ...START, tick: 2240 }, [
    tripletQuarter,
  ])
  assert.deepEqual(describe(score, 0), [
    'G:eighth3',
    'C:quarter3',
    'r:quarter',
    'r:half',
  ])
})

test('a tuplet group that would cross the barline is refused', () => {
  const at = { ...START, tick: 23520 }
  assert.throws(
    () => writeEvents(emptyScore(2), at, tripletGroup()),
    WriteRefused,
  )
})

test('a note written into a voice that runs past its barline is not cut', () => {
  const fiveFour = writeEvents(emptyScore(2, 5), START, [
    note('quarter'),
    note('quarter'),
    note('quarter'),
    note('quarter'),
    note('quarter'),
  ]).score
  const overFull = setTime(fiveFour, 0, { beats: 4, beatType: 4 })
  const { score } = writeEvents(overFull, { ...START, tick: 20160 }, [
    note('half', 0, 'G'),
  ])
  assert.deepEqual(describe(score, 0), [
    'C:quarter',
    'C:quarter',
    'C:quarter',
    'G:half',
  ])
  assert.deepEqual(describe(score, 1), ['r:whole'])
})

test('a pickup lasts as long as its notes, and the next note follows it', () => {
  const typed = writeEvents(emptyScore(2), START, [note('quarter')]).score
  const pickup = setPickup(typed, 0, true)
  assert.deepEqual(describe(pickup, 0), ['C:quarter'])
  const { score, cursor } = writeEvents(pickup, { ...START, tick: 6720 }, [
    note('half', 0, 'G'),
  ])
  assert.deepEqual(describe(score, 0), ['C:quarter'])
  assert.deepEqual(describe(score, 1), ['G:half', 'r:half'])
  assert.deepEqual(cursor, { ...START, measure: 1, tick: 13440 })
})

test('taking the pickup off fills the measure out with rests again', () => {
  const typed = writeEvents(emptyScore(1), START, [note('quarter')]).score
  const score = setPickup(setPickup(typed, 0, true), 0, false)
  assert.deepEqual(describe(score, 0), ['C:quarter', 'r:quarter', 'r:half'])
  assert.equal(score.measures[0]?.pickup, undefined)
})

test('a second voice that stops early gets no rests when the pickup comes off', () => {
  const second = { ...START, voice: 1 }
  const typed = writeEvents(emptyScore(1), START, [note('half')]).score
  const short = writeEvents(typed, second, [
    note('quarter', 0, 'G'),
    ...Array.from({ length: 3 }, () => ({
      ...note('quarter'),
      notes: [],
      hidden: true,
    })),
  ]).score
  const score = setPickup(setPickup(short, 0, true), 0, false)
  assert.deepEqual(describe(score, 0), ['C:half', 'r:half'])
  assert.deepEqual(voiceAt(score, second).events, [note('quarter', 0, 'G')])
})

test('a note typed past the end of a second voice leaves the time between unprinted', () => {
  const second = { ...START, voice: 1 }
  const short = writeEvents(emptyScore(1), second, [
    note('quarter'),
    { ...note('half', 1), notes: [], hidden: true },
  ]).score
  assert.deepEqual(voiceAt(short, second).events, [note('quarter')])
  const { score } = writeEvents(short, { ...second, tick: 13440 }, [
    note('half', 0, 'G'),
  ])
  assert.deepEqual(voiceAt(score, second).events, [
    note('quarter'),
    { ...note('quarter'), notes: [], hidden: true },
    note('half', 0, 'G'),
  ])
})

test('a note that could not be cut at the barline is refused', () => {
  const triplet: Duration = { ...TRIPLET_EIGHTH, base: 'quarter' }
  const filled = writeEvents(emptyScore(2), { ...START, tick: 13440 }, [
    { duration: triplet, notes: [{ step: 'C', alter: 0, octave: 4 }] },
    { duration: triplet, notes: [] },
    { duration: triplet, notes: [] },
  ]).score
  const lastSlot = { ...START, tick: 22400 }
  assert.throws(
    () =>
      writeEvents(filled, lastSlot, [
        {
          duration: { base: 'half', dots: 0, tuplet: triplet.tuplet },
          notes: [],
        },
      ]),
    WriteRefused,
  )
})

test('two triplet groups pasted together go in as two groups', () => {
  const groups = [...tripletGroup(), ...tripletGroup()]
  const { score } = writeEvents(
    emptyScore(2),
    { ...START, tick: 20160 },
    groups,
  )
  assert.deepEqual(describe(score, 0), [
    'r:half',
    'r:quarter',
    'G:eighth3',
    'r:eighth3',
    'r:eighth3',
  ])
  assert.deepEqual(describe(score, 1), [
    'G:eighth3',
    'r:eighth3',
    'r:eighth3',
    'r:quarter',
    'r:half',
  ])
})

test('a tied note made shorter is no longer tied', () => {
  const two = writeEvents(emptyScore(1), START, [
    note('half'),
    note('half'),
  ]).score
  const first = { ...START, event: 0 }
  const { score: shortened } = setDuration(toggleTie(two, first), first, {
    base: 'quarter',
    dots: 0,
  })
  assert.deepEqual(describe(shortened, 0), ['C:quarter', 'r:quarter', 'C:half'])
})

test('deleting the note a tie led to takes the tie away with it', () => {
  const two = writeEvents(emptyScore(1), START, [
    note('quarter'),
    note('quarter'),
  ]).score
  const first = { ...START, event: 0 }
  const tied = toggleTie(two, first)
  assert.equal(eventAt(tied, first).notes[0]?.tieToNext, true)
  const deleted = deleteEvents(tied, [{ ...START, event: 1 }])
  assert.equal(eventAt(deleted, first).notes[0]?.tieToNext, undefined)
})

test('deleting the note a slur ended on takes the slur away with it', () => {
  const three = writeEvents(emptyScore(1), START, [
    note('quarter'),
    note('quarter'),
    note('quarter'),
  ]).score
  const first = { ...START, event: 0 }
  const last = { ...START, event: 2 }
  const deleted = deleteEvents(toggleSlur(three, first, last), [last])
  assert.equal(eventAt(deleted, first).slurStart, undefined)
})

test('a note typed over the end of a tie is no longer tied to', () => {
  const two = writeEvents(emptyScore(1), START, [
    note('quarter'),
    note('quarter'),
  ]).score
  const tied = toggleTie(two, { ...START, event: 0 })
  const { score } = writeEvents(tied, { ...START, tick: 6720 }, [
    note('quarter', 0, 'G'),
  ])
  assert.deepEqual(describe(score, 0), ['C:quarter', 'G:quarter', 'r:half'])
})

test('a note written into time a second voice leaves unprinted leaves the rest of it unprinted', () => {
  const unprinted: Event = {
    duration: { base: 'half', dots: 0 },
    notes: [],
    hidden: true,
  }
  const second = { ...START, voice: 1 }
  const gapped = writeEvents(emptyScore(1), second, [
    unprinted,
    note('half', 0, 'G'),
  ]).score
  const { score } = writeEvents(gapped, second, [note('quarter')])
  assert.deepEqual(
    voiceAt(score, second).events.map((event) => [
      event.notes.map((n) => n.step).join('') || 'r',
      event.duration.base,
      event.hidden === true,
    ]),
    [
      ['C', 'quarter', false],
      ['r', 'quarter', true],
      ['G', 'half', false],
    ],
  )
})

test('a rest that is not printed is printed when it is written into the first voice', () => {
  const unprinted: Event = {
    duration: { base: 'half', dots: 0 },
    notes: [],
    hidden: true,
  }
  const { score } = writeEvents(emptyScore(1), START, [
    unprinted,
    note('half', 0, 'G'),
  ])
  assert.deepEqual(voiceAt(score, START).events, [
    { duration: { base: 'half', dots: 0 }, notes: [] },
    note('half', 0, 'G'),
  ])
})

test('a note put in before others moves them on with their marks, into the rest that ends the measure', () => {
  const quarters = [note('quarter'), note('quarter'), note('quarter', 0, 'G')]
  const typed = writeEvents(emptyScore(2), START, [
    ...quarters,
    note('half', 0, 'G'),
  ]).score
  const at = { ...START, event: 1 }
  const tied = toggleTie(deleteEvents(typed, [{ ...at, event: 3 }]), {
    ...at,
    event: 0,
  })
  const slurred = toggleSlur(tied, at, { ...at, event: 2 })
  const third = { ...START, tick: 6720 }
  const { score, cursor } = insertEvents(slurred, { ...third, tick: 13440 }, [
    note('eighth'),
  ])
  assert.deepEqual(describe(score, 0), [
    'C:quarter~',
    'C:quarter',
    'C:eighth',
    'G:quarter',
    'r:eighth',
  ])
  assert.deepEqual(cursor, { ...START, tick: 16800 })
  assert.equal(eventAt(score, { ...at, event: 3 }).slurEnd, true)
  assert.deepEqual(describe(score, 1), describe(slurred, 1))
})

test('a note is put in before a triplet and never into one, nor where the measure is full', () => {
  const triplet = {
    base: 'eighth',
    dots: 0,
    tuplet: { actual: 3, normal: 2 },
  } as const
  const three = [0, 1, 2].map((): Event => ({
    ...note('eighth'),
    duration: triplet,
  }))
  const { score } = writeEvents(emptyScore(1), START, three)
  const before = insertEvents(score, START, [note('half', 0, 'G')])
  assert.deepEqual(describe(before.score, 0), [
    'G:half',
    'C:eighth3',
    'C:eighth3',
    'C:eighth3',
    'r:quarter',
  ])
  assert.throws(
    () => insertEvents(score, { ...START, tick: 2240 }, [note('eighth')]),
    WriteRefused,
  )
  assert.throws(
    () => insertEvents(before.score, START, [note('half')]),
    WriteRefused,
  )
})

const QUARTER: Duration = { base: 'quarter', dots: 0 }

// Each event of a measure with its notes, and all else that is written at it.
function marked(score: Score, measure = 0): [string, Partial<Event>][] {
  const names = describe(score, measure)
  return voiceAt(score, { ...START, measure }).events.map(
    ({ duration: _, notes: __, ...marks }, index) => [
      names[index] ?? '',
      marks,
    ],
  )
}

test('a note written over another or over a rest has what stood at its moment, and nothing that was the old note’s', () => {
  const moment = {
    chordSymbol: 'C',
    dynamic: 'f',
    words: 'dolce',
    wordsBelow: true,
    lyrics: [
      { verse: 1, text: 'glo', hyphenAfter: true },
      { verse: 2, text: 'sing' },
    ],
  } satisfies Partial<Event>
  const held = { fermata: true, fermataSide: 'below' } as const
  const before = writeEvents(emptyScore(1), START, [
    { ...note('quarter'), ...moment, ...held, articulations: ['staccato'] },
    { duration: QUARTER, notes: [], ...held, chordSymbol: 'F' },
  ]).score
  const { score, removed } = writeEvents(before, START, [
    note('quarter', 0, 'G'),
    note('quarter', 0, 'G'),
  ])
  assert.deepEqual(marked(score), [
    ['G:quarter', moment],
    ['G:quarter', { ...held, chordSymbol: 'F' }],
    ['r:half', {}],
  ])
  assert.deepEqual(removed, {})
})

test('what stands where no note begins goes on the one that sounds there, a verse’s syllables in their order, and what has no place left is counted', () => {
  const before = writeEvents(emptyScore(1), START, [
    {
      ...note('quarter'),
      lyrics: [{ verse: 1, text: 'glo', hyphenAfter: true }],
    },
    {
      ...note('quarter'),
      chordSymbol: 'F',
      dynamic: 'p',
      words: 'dolce',
      lyrics: [{ verse: 1, text: 'ri', hyphenAfter: true }],
    },
    {
      ...note('quarter'),
      chordSymbol: 'G',
      dynamic: 'f',
      words: 'legato',
      lyrics: [{ verse: 1, text: 'a' }],
    },
  ]).score
  const { score, removed } = writeEvents(before, START, [note('half', 1, 'G')])
  assert.deepEqual(marked(score), [
    [
      'G:half.',
      {
        chordSymbol: 'F',
        dynamic: 'p',
        words: 'dolce',
        lyrics: [{ verse: 1, text: 'glo-ri-a' }],
      },
    ],
    ['r:quarter', {}],
  ])
  assert.deepEqual(removed, { 'chord symbol': 1, dynamic: 1, words: 1 })
})

test('a written note’s own marks take the place of other ones, which are counted, and the same ones are not', () => {
  const sung = (text: string, chordSymbol: string): Event => ({
    ...note('quarter'),
    chordSymbol,
    lyrics: [{ verse: 1, text }],
  })
  const before = writeEvents(emptyScore(1), START, [
    sung('la', 'C'),
    sung('mi', 'F'),
  ]).score
  const { score, removed } = writeEvents(before, START, [
    sung('la', 'C'),
    sung('so', 'G'),
  ])
  assert.deepEqual(marked(score).slice(0, 2), [
    ['C:quarter', { chordSymbol: 'C', lyrics: [{ verse: 1, text: 'la' }] }],
    ['C:quarter', { chordSymbol: 'G', lyrics: [{ verse: 1, text: 'so' }] }],
  ])
  assert.deepEqual(removed, { 'chord symbol': 1, lyric: 1 })
})

test('a rest written over chord names is as many rests as leave each on its beat', () => {
  const named = ['C', 'F', 'G'].map((chordSymbol) => ({
    ...note('quarter'),
    chordSymbol,
  }))
  const before = writeEvents(emptyScore(1), START, named).score
  const { score, cursor } = writeEvents(before, START, [
    { duration: { base: 'whole', dots: 0 }, notes: [] },
  ])
  assert.deepEqual(marked(score), [
    ['r:quarter', { chordSymbol: 'C' }],
    ['r:quarter', { chordSymbol: 'F' }],
    ['r:half', { chordSymbol: 'G' }],
  ])
  assert.deepEqual(cursor, { ...START, tick: 26880 })
})

test('slurs and hairpins keep their ends under other notes, and go, counted, where one note is all they have left', () => {
  const before = writeEvents(emptyScore(1), START, [
    { ...note('quarter'), slurStart: true, hairpinStart: 'crescendo' },
    note('quarter'),
    { ...note('quarter'), slurEnd: true, hairpinEnd: true },
    note('quarter'),
  ]).score
  const eighths = Array.from({ length: 6 }, () => note('eighth', 0, 'G'))
  const over = writeEvents(before, START, eighths)
  assert.deepEqual(
    marked(over.score).map(([, marks]) => marks),
    [
      { slurStart: true, hairpinStart: 'crescendo' },
      {},
      {},
      {},
      { slurEnd: true },
      { hairpinEnd: true },
      {},
    ],
  )
  assert.deepEqual(over.removed, {})
  // The slur ends on the last note before a rest.
  const rested = writeEvents(before, { ...START, tick: 13440 }, [
    { duration: QUARTER, notes: [] },
  ])
  assert.deepEqual(
    marked(rested.score).map(([, marks]) => marks),
    [
      { slurStart: true, hairpinStart: 'crescendo' },
      { slurEnd: true },
      { hairpinEnd: true },
      {},
    ],
  )
  const one = writeEvents(before, START, [note('half', 1)])
  assert.deepEqual(marked(one.score)[0], [
    'C:half.',
    { hairpinStart: 'crescendo', hairpinEnd: true },
  ])
  assert.deepEqual(one.removed, { slur: 1 })
})

test('a slur stays over notes that come with half a slur of their own, and gives way to a whole one', () => {
  const before = writeEvents(emptyScore(1), START, [
    { ...note('quarter'), slurStart: true },
    note('quarter'),
    note('quarter'),
    { ...note('quarter'), slurEnd: true },
  ]).score
  const over = (first: Partial<Event>, second: Partial<Event>) => {
    const { score, removed } = writeEvents(before, { ...START, tick: 6720 }, [
      { ...note('quarter', 0, 'G'), ...first },
      { ...note('quarter', 0, 'G'), ...second },
    ])
    return [marked(score).map(([, marks]) => marks), removed]
  }
  const [start, end] = [{ slurStart: true }, { slurEnd: true }]
  assert.deepEqual(over(end, start), [[start, {}, {}, end], {}])
  assert.deepEqual(over(start, end), [[{}, start, end, {}], { slur: 1 }])
})

test('a syllable lasts as long as it did over other notes than it had', () => {
  const before = writeEvents(emptyScore(2), START, [
    { ...note('quarter'), lyrics: [{ verse: 1, text: 'ah', heldOver: 2 }] },
    note('quarter'),
    note('half'),
    note('whole', 0, 'G'),
  ]).score
  const heldOver = (events: Event[]) =>
    voiceAt(writeEvents(before, START, events).score, START).events[0]
      ?.lyrics?.[0]?.heldOver
  const eighths = Array.from({ length: 8 }, () => note('eighth', 0, 'G'))
  assert.deepEqual(
    [heldOver(eighths), heldOver([note('whole')])],
    [7, undefined],
  )
})

test('a note put in before others leaves no mark of theirs where they were', () => {
  const before = writeEvents(emptyScore(1), START, [
    { ...note('quarter'), chordSymbol: 'C' },
  ]).score
  const { score } = insertEvents(before, START, [note('quarter', 0, 'G')])
  assert.deepEqual(marked(score), [
    ['G:quarter', {}],
    ['C:quarter', { chordSymbol: 'C' }],
    ['r:half', {}],
  ])
})
