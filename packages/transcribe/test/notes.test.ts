import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { notesOf, type TranscribedNote } from '../src/index.ts'

const KEYS = 88
const FRAMES = 100
// Middle C is the fortieth of the model's keys, which start at A0.
const C4 = 39

// What the model says of a little over a second in which nothing sounds.
function silence() {
  return {
    sounding: new Float32Array(FRAMES * KEYS),
    starting: new Float32Array(FRAMES * KEYS),
  }
}

function fill(
  likelihoods: Float32Array,
  key: number,
  from: number,
  to: number,
  likelihood: number,
): void {
  for (let frame = from; frame < to; frame += 1) {
    likelihoods[frame * KEYS + key] = likelihood
  }
}

// Times to the thousandth of a second, and likelihoods to the hundredth.
function rounded(notes: TranscribedNote[]): TranscribedNote[] {
  return notes.map(({ midi, start, end, confidence, attack }) => ({
    midi,
    start: Math.round(start * 1000) / 1000,
    end: Math.round(end * 1000) / 1000,
    confidence: Math.round(confidence * 100) / 100,
    attack: Math.round(attack * 100) / 100,
  }))
}

describe("notes are made of the model's likelihoods", () => {
  test('a note starts where a start is likely and lasts while it likely sounds', () => {
    const heard = silence()
    fill(heard.starting, C4, 10, 11, 0.9)
    fill(heard.sounding, C4, 10, 40, 0.8)
    // A frame is 256 samples of 22,050 a second, so 11.6 milliseconds.
    assert.deepEqual(rounded(notesOf(heard)), [
      { midi: 60, start: 0.116, end: 0.464, confidence: 0.8, attack: 0.9 },
    ])
  })

  test('a note of eleven frames, about an eighth of a second, is none', () => {
    const heard = silence()
    fill(heard.starting, C4, 10, 11, 0.9)
    fill(heard.sounding, C4, 10, 21, 0.8)
    assert.deepEqual(notesOf(heard), [])
  })

  test('a note goes on through ten frames in which it hardly sounds, and ends at eleven', () => {
    const heard = silence()
    fill(heard.starting, C4, 10, 11, 0.9)
    fill(heard.sounding, C4, 10, 30, 0.5)
    fill(heard.sounding, C4, 30, 40, 0.25)
    fill(heard.sounding, C4, 40, 55, 0.5)
    fill(heard.starting, C4 + 2, 10, 11, 0.9)
    fill(heard.sounding, C4 + 2, 10, 30, 0.5)
    fill(heard.sounding, C4 + 2, 30, 41, 0.25)
    fill(heard.sounding, C4 + 2, 41, 45, 0.5)
    assert.deepEqual(
      rounded(notesOf(heard)).map(({ midi, start, end }) => [midi, start, end]),
      [
        [60, 0.116, 0.639],
        [62, 0.116, 0.348],
      ],
    )
  })

  test('a note struck again while it sounds is two notes, the first ending where the second starts', () => {
    const heard = silence()
    fill(heard.starting, C4, 10, 11, 0.9)
    fill(heard.starting, C4, 50, 51, 0.8)
    fill(heard.sounding, C4, 10, 90, 0.8)
    assert.deepEqual(
      rounded(notesOf(heard)).map(({ start, end, attack }) => [
        start,
        end,
        attack,
      ]),
      [
        [0.116, 0.58, 0.9],
        [0.58, 1.045, 0.8],
      ],
    )
  })

  test('a note that sounds clearly with no start heard is still a note, with no attack', () => {
    const heard = silence()
    // It swells from frame 20 to frame 59, so that nowhere does its
    // likelihood jump. The note ends a frame before its strongest moment
    // when nothing follows that.
    for (let frame = 20; frame < 60; frame += 1) {
      fill(heard.sounding, C4, frame, frame + 1, 0.3 + (frame - 20) / 100)
    }
    assert.deepEqual(rounded(notesOf(heard)), [
      { midi: 60, start: 0.232, end: 0.685, confidence: 0.49, attack: 0 },
    ])
  })

  test('a start the model did not hear is found where the likelihood of the note jumps', () => {
    const heard = silence()
    fill(heard.starting, C4 + 4, 10, 11, 0.9)
    fill(heard.sounding, C4 + 4, 10, 90, 0.8)
    fill(heard.sounding, C4, 50, 90, 0.8)
    assert.deepEqual(
      rounded(notesOf(heard)).map(({ midi, start, attack }) => [
        midi,
        start,
        attack,
      ]),
      [
        [64, 0.116, 0.9],
        [60, 0.58, 0],
      ],
    )
  })

  test('of notes with no start heard, one takes in what shows more faintly beside it, and the rest are found', () => {
    const heard = silence()
    // They swell, so that nowhere does a likelihood jump.
    for (let frame = 20; frame < 60; frame += 1) {
      const rise = (frame - 20) / 100
      fill(heard.sounding, C4, frame, frame + 1, 0.4 + rise)
      fill(heard.sounding, C4 + 1, frame, frame + 1, 0.31 + rise)
      fill(heard.sounding, C4 + 7, frame, frame + 1, 0.35 + rise)
    }
    assert.deepEqual(
      notesOf(heard).map(({ midi }) => midi),
      [60, 67],
    )
  })

  test('a strong note that shows faintly on the key beside it is one note', () => {
    const heard = silence()
    fill(heard.starting, C4, 10, 11, 0.9)
    fill(heard.sounding, C4, 10, 40, 0.8)
    fill(heard.sounding, C4 + 1, 10, 40, 0.4)
    assert.deepEqual(
      notesOf(heard).map(({ midi }) => midi),
      [60],
    )
  })
})
