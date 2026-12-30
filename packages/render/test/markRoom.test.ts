// Which marks stand over and under a note, and the room they are given.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Event, MeasureMeta, Note, StaffMeasure } from '@gakufu/core'
import { marksOn, marksReach, type MarkPlace } from '../src/markRoom.ts'
import { octaveLineReach } from '../src/rows.ts'

const QUARTER = { base: 'quarter', dots: 0 } as const

function note(step: Note['step'], octave: number, more: Partial<Note>): Note {
  return { step, alter: 0, octave, ...more }
}

const COMMON_TIME: MeasureMeta = {
  time: { beats: 4, beatType: 4 },
  key: { fifths: 0, mode: 'major' },
}

const RIGHT_HAND: MarkPlace = {
  instrument: 'piano',
  hand: 'right',
  voice: 0,
  voices: 1,
}

function texts(event: Event, side: 'above' | 'below', place = RIGHT_HAND) {
  return marksOn(event, side, place).map((mark) =>
    'text' in mark ? mark.text : mark.kind,
  )
}

test("a chord's numbers go from the note outward so they read lowest at the bottom, with a fermata outside them", () => {
  const chord: Event = {
    duration: QUARTER,
    notes: [
      note('G', 4, { finger: 5 }),
      note('C', 4, { finger: 1 }),
      note('E', 4, { finger: 3 }),
    ],
    fermata: true,
  }
  assert.deepEqual(texts(chord, 'above'), ['1', '3', '5', 'fermata'])
  assert.deepEqual(texts(chord, 'below'), [])
  const leftHand: MarkPlace = { ...RIGHT_HAND, hand: 'left' }
  assert.deepEqual(texts(chord, 'below', leftHand), ['5', '3', '1'])
  assert.deepEqual(texts(chord, 'above', leftHand), ['fermata'])
})

test('an ornament is over its note on either staff, outside the fingers, with its accidental over it and a fermata outside both', () => {
  const trilled: Event = {
    duration: QUARTER,
    notes: [note('C', 4, { finger: 1 })],
    ornament: { kind: 'trill', alter: -1 },
    fermata: true,
  }
  assert.deepEqual(marksOn(trilled, 'above', RIGHT_HAND), [
    { kind: 'finger', text: '1' },
    { kind: 'ornament', ornament: 'trill' },
    { kind: 'ornamentSign', alter: -1 },
    { kind: 'fermata' },
  ])
  const leftHand: MarkPlace = { ...RIGHT_HAND, hand: 'left' }
  assert.deepEqual(marksOn(trilled, 'above', leftHand), [
    { kind: 'ornament', ornament: 'trill' },
    { kind: 'ornamentSign', alter: -1 },
    { kind: 'fermata' },
  ])
  assert.deepEqual(marksOn(trilled, 'below', leftHand), [
    { kind: 'finger', text: '1' },
  ])
})

test('a number given a side, and the marks of a second voice, stand on that side', () => {
  const crossing: Event = {
    duration: QUARTER,
    notes: [
      note('C', 4, { finger: 1 }),
      note('E', 4, { finger: 2, fingerSide: 'below' }),
    ],
  }
  assert.deepEqual(texts(crossing, 'above'), ['1'])
  assert.deepEqual(texts(crossing, 'below'), ['2'])
  const held: Event = {
    duration: QUARTER,
    notes: [note('C', 4, { finger: 1 })],
    fermata: true,
  }
  const lowerVoice = { ...RIGHT_HAND, voice: 1, voices: 2 }
  assert.deepEqual(texts(held, 'below', lowerVoice), ['1', 'fermata'])
})

test("a guitar's fretting finger stands beside its head, and only its plucking finger over it", () => {
  const plucked: Event = {
    duration: QUARTER,
    notes: [note('E', 3, { finger: 2, pluck: 'i' })],
  }
  const guitar: MarkPlace = { ...RIGHT_HAND, instrument: 'guitar' }
  assert.deepEqual(texts(plucked, 'above', guitar), ['i'])
})

function reach(events: Event[]) {
  const measures: StaffMeasure[] = [{ clef: 'treble', voices: [{ events }] }]
  return marksReach(measures, [COMMON_TIME], {
    instrument: 'piano',
    hand: 'right',
  })
}

test('a staff with no marks is given no room for them, and each mark adds its own', () => {
  // B4 is on the middle line, so nothing of it is out of the staff.
  const plain: Event = { duration: QUARTER, notes: [note('B', 4, {})] }
  assert.deepEqual(reach([plain]), { above: 0, below: 0 })
  const fingered = { ...plain, notes: [note('B', 4, { finger: 3 })] }
  // The stem may go up, three and a half spaces from the middle line: a
  // space and a half out of the staff. Then half a space and the number.
  assert.deepEqual(reach([fingered]), { above: 3, below: 0 })
  // And half a space and a fermata, a space and a half high.
  assert.deepEqual(reach([{ ...fingered, fermata: true }]), {
    above: 5,
    below: 0,
  })
})

test('beamed notes are given room for their numbers on the side their beam is not', () => {
  const EIGHTH = { base: 'eighth', dots: 0 } as const
  const eighths = (octave: number): Event[] =>
    ['C', 'D', 'E', 'F'].map((step, index) => ({
      duration: EIGHTH,
      notes: [
        note(step as Note['step'], octave, index === 0 ? { finger: 1 } : {}),
      ],
    }))
  // High notes hang from their beam, so the number stands by the head:
  // two spaces up to the head on its second ledger line, 1.8 for the head
  // and a sign that may stand before it, and a space and a half of number.
  assert.deepEqual(reach(eighths(6)), { above: 5.3, below: 0 })
  // Low ones stand under theirs. From C4, five spaces under the top line,
  // the stem and its beam may reach that line, and the number is past it.
  assert.deepEqual(reach(eighths(4)), { above: 1.5, below: 0 })
})

test('a tuplet has room outside the fingers of its notes, and a fermata outside the tuplet', () => {
  const triplet = {
    base: 'quarter',
    dots: 0,
    tuplet: { actual: 3, normal: 2 },
  } as const
  const plain: Event = { duration: triplet, notes: [note('B', 4, {})] }
  const fingered = { ...plain, notes: [note('B', 4, { finger: 3 })] }
  // The stem ends a space and a half out of the staff. Then half a space and
  // the bracket with the tuplet's number, 1.7 high.
  assert.equal(reach([plain, plain, plain]).above, 3.7)
  // A finger's number takes a space and a half more.
  assert.equal(reach([fingered, plain, plain]).above, 5.2)
  // And half a space and a fermata, over a note with no finger too.
  assert.equal(reach([fingered, plain, { ...plain, fermata: true }]).above, 7.2)
})

test("a second voice's tuplet has the room for its bracket under the staff", () => {
  const triplet = {
    base: 'quarter',
    dots: 0,
    tuplet: { actual: 3, normal: 2 },
  } as const
  const plain: Event = { duration: triplet, notes: [note('B', 4, {})] }
  const whole: Event = {
    duration: { base: 'whole', dots: 0 },
    notes: [note('F', 5, {})],
  }
  const voices = [{ events: [whole] }, { events: [plain, plain, plain] }]
  // The stems go down as far as they went up, a space and a half out of the
  // staff, and the bracket is half a space from them.
  assert.deepEqual(
    marksReach([{ clef: 'treble', voices }], [COMMON_TIME], {
      instrument: 'piano',
      hand: 'right',
    }),
    { above: 0, below: 3.7 },
  )
})

test('a triplet under a beam takes no room of its own where no mark stands by its notes', () => {
  const eighth = {
    base: 'eighth',
    dots: 0,
    tuplet: { actual: 3, normal: 2 },
  } as const
  const plain: Event = { duration: eighth, notes: [note('E', 4, {})] }
  assert.deepEqual(reach([plain, plain, plain]), { above: 0, below: 0 })
})

test('fermatas on short notes in a row have room to stand one outside the other', () => {
  const eighth = { base: 'eighth', dots: 0 } as const
  const held: Event = {
    duration: eighth,
    notes: [note('E', 4, {})],
    fermata: true,
  }
  // The stem goes up, under a beam as much as five spaces from the bottom line:
  // a space out of the staff. Then half a space and a fermata.
  assert.equal(reach([held]).above, 3)
  assert.equal(reach([held, held]).above, 5)
})

test('a mark under a slur that may lie on its side is given room past the slur', () => {
  const fingered = (
    step: Note['step'],
    octave: number,
    more: Partial<Event>,
  ) => ({
    duration: QUARTER,
    notes: [note(step, octave, { finger: 1 })],
    ...more,
  })
  // These stems go down, so the slur lies over the heads: two spaces over
  // the sign a head on the top line may have, which is 1.8 out of the staff.
  const high = [
    fingered('F', 5, { slurStart: true }),
    fingered('E', 5, { slurEnd: true }),
  ]
  // Then half a space and the number.
  assert.equal(reach(high).above, 5.3)
  // These stems go up, so the slur lies under the heads and the numbers
  // need only clear the stems, which end inside the staff.
  const low = [
    fingered('E', 4, { slurStart: true }),
    fingered('F', 4, { slurEnd: true }),
  ]
  assert.equal(reach(low).above, 1.5)
})

test('an octave line stands clear of a note by the clef the note is under, where that changes inside the measure', () => {
  const half = { base: 'half', dots: 0 } as const
  const measure: StaffMeasure = {
    clef: 'treble',
    clefChanges: [{ at: 13440, clef: 'bass' }],
    voices: [
      {
        events: [
          { duration: half, notes: [] },
          { duration: half, notes: [note('C', 4, {})] },
        ],
      },
    ],
  }
  // On the first ledger line over the bass staff, the head reaches a space
  // and a half out of it. Then the gap of 0.7 and the number, 1.5 high.
  assert.equal(octaveLineReach([measure], [COMMON_TIME], 'above', 0), 3.7)
})

test('a finger’s number in a circle is given the circle’s room', () => {
  const plain: Event = {
    duration: QUARTER,
    notes: [note('B', 4, { finger: 3 })],
  }
  const circled: Event = {
    duration: QUARTER,
    notes: [note('B', 4, { finger: 3, fingerCircled: true })],
  }
  assert.equal(reach([plain]).above, 3)
  assert.equal(reach([circled]).above, 3.6)
})
