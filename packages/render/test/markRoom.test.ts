// Which marks stand over and under a note, and the room they are given.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Event, Note, StaffMeasure } from '@gakufu/core'
import { marksOn, marksReach, type MarkPlace } from '../src/markRoom.ts'

const QUARTER = { base: 'quarter', dots: 0 } as const

function note(step: Note['step'], octave: number, more: Partial<Note>): Note {
  return { step, alter: 0, octave, ...more }
}

const RIGHT_HAND: MarkPlace = {
  instrument: 'piano',
  staff: 0,
  voice: 0,
  voices: 1,
}

function texts(event: Event, side: 'above' | 'below', place = RIGHT_HAND) {
  return marksOn(event, side, place).map(({ kind, text }) => text || kind)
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
  const leftHand = { ...RIGHT_HAND, staff: 1 }
  assert.deepEqual(texts(chord, 'below', leftHand), ['5', '3', '1'])
  assert.deepEqual(texts(chord, 'above', leftHand), ['fermata'])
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
  return marksReach(measures, { instrument: 'piano', staff: 0 })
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
