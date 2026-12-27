import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { DurationBase, Event, Part, Step } from '@gakufu/core'
import { tiesFrom } from '../src/ties.ts'

function event(base: DurationBase, steps: Step[], isTied = false): Event {
  return {
    duration: { base, dots: 0 },
    notes: steps.map((step) => ({
      step,
      alter: 0,
      octave: 4,
      ...(isTied && { tieToNext: true }),
    })),
  }
}

// A part of one staff from each measure's voices.
function part(measures: Event[][][]): Part {
  return {
    instrument: 'piano',
    staves: [
      {
        measures: measures.map((voices) => ({
          clef: 'treble',
          voices: voices.map((events) => ({ events })),
        })),
      },
    ],
  }
}

// Where each tie of the first measure leads: the measure, the voice, and
// the note.
function leadsTo(of: Part): (string | undefined)[] {
  return tiesFrom(of, 0).map(
    ({ to }) =>
      to && `${to.isInNext ? 'next' : 'same'} ${to.voice} ${to.pitch.step}`,
  )
}

test('notes tied one after another into a chord all lead to it', () => {
  const built = part([
    [
      [
        event('quarter', ['C'], true),
        event('quarter', ['E'], true),
        event('half', ['G'], true),
      ],
    ],
    [[event('whole', ['C', 'E', 'G'])]],
  ])
  assert.deepEqual(leadsTo(built), ['next 0 C', 'next 0 E', 'next 0 G'])
})

test('a tie leads into another voice when its own does not have the note', () => {
  const crossing = part([
    [
      [event('half', ['C'], true), event('half', ['E'])],
      [event('half', ['G'])],
    ],
    [[event('whole', ['E'])], [event('whole', ['C'])]],
  ])
  const inNext = part([
    [[event('whole', ['C'], true)], [event('whole', ['G'])]],
    [[event('whole', ['C'])], [event('whole', ['C'])]],
  ])
  assert.deepEqual(leadsTo(crossing), ['next 1 C'])
  assert.deepEqual(leadsTo(inNext), ['next 0 C'])
})

test('a tie to a note that is nowhere in this measure or the next leads nowhere', () => {
  const loose = part([
    [[event('whole', ['C'], true)]],
    [[event('whole', ['E'])]],
    [[event('whole', ['C'])]],
  ])
  assert.deepEqual(leadsTo(loose), [undefined])
})
