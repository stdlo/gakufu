// Which marks stand over and under a note.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Event, Note } from '@gakufu/core'
import { marksOn, type MarkPlace } from '../src/markRoom.ts'

const QUARTER = { base: 'quarter', dots: 0 } as const

function note(step: Note['step'], octave: number, more: Partial<Note>): Note {
  return { step, alter: 0, octave, ...more }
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

test('a number says which note of its chord it is for, however the notes stand', () => {
  const chord: Event = {
    duration: QUARTER,
    notes: [
      note('G', 4, { finger: 5 }),
      note('C', 4, {}),
      note('E', 4, { finger: 3 }),
    ],
  }
  assert.deepEqual(marksOn(chord, 'above', RIGHT_HAND), [
    { kind: 'finger', text: '3', note: 2 },
    { kind: 'finger', text: '5', note: 0 },
  ])
})

test('an ornament is over its note on either staff, outside the fingers, with its accidental over it and a fermata outside both', () => {
  const trilled: Event = {
    duration: QUARTER,
    notes: [note('C', 4, { finger: 1 })],
    ornament: { kind: 'trill', alter: -1 },
    fermata: true,
  }
  assert.deepEqual(marksOn(trilled, 'above', RIGHT_HAND), [
    { kind: 'finger', text: '1', note: 0 },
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
    { kind: 'finger', text: '1', note: 0 },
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
