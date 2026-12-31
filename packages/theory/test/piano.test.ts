import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Pitch } from '@gakufu/core'
import {
  closePosition,
  keyboardStart,
  parseChord,
  pianoShapes,
  pitchClassName,
  type PianoShape,
} from '../src/index.ts'

function shapes(symbol: string): PianoShape[] {
  const chord = parseChord(symbol)
  assert.ok(chord)
  return pianoShapes(chord)
}

function written(pitches: Pitch[]): string {
  return pitches.map((pitch) => pitchClassName(pitch) + pitch.octave).join(' ')
}

function fingers(part: PianoShape['left']): string {
  return part.map(({ finger }) => finger).join(' ')
}

test('a triad has root position and two inversions, with each hand', () => {
  const found = shapes('C').map(({ pitches, left, right }) => [
    written(pitches),
    fingers(left),
    fingers(right),
  ])
  assert.deepEqual(found, [
    ['C4 E4 G4', '5 3 1', '1 3 5'],
    ['E4 G4 C5', '5 3 1', '1 2 5'],
    ['G4 C5 E5', '5 2 1', '1 3 5'],
  ])
})

test('a seventh has three inversions, each spelled as its chord', () => {
  assert.deepEqual(
    shapes('F#m7').map(({ pitches }) => written(pitches)),
    ['F#4 A4 C#5 E5', 'A4 C#5 E5 F#5', 'C#4 E4 F#4 A4', 'E4 F#4 A4 C#5'],
  )
})

test('a seventh and its inversions leave out the third finger or the fourth, as their gaps fall', () => {
  assert.deepEqual(
    shapes('C7').map(({ left, right }) => [fingers(left), fingers(right)]),
    [
      ['5 3 2 1', '1 2 3 5'],
      ['5 3 2 1', '1 2 4 5'],
      ['5 3 2 1', '1 2 3 5'],
      ['5 4 2 1', '1 2 4 5'],
    ],
  )
})

test('a suspended fourth is held with the fourth finger beside the little one', () => {
  const [root] = shapes('Csus4')
  assert.ok(root)
  assert.equal(fingers(root.right), '1 4 5')
  assert.equal(fingers(root.left), '5 2 1')
})

test('a slash chord starts with the inversion that has its bass', () => {
  const [first] = shapes('Am7/G')
  assert.ok(first)
  assert.equal(first.inversion, 3)
  assert.equal(written(first.pitches), 'G4 A4 C5 E5')
})

test('a shape wider than an octave is shared between the hands', () => {
  const [first] = shapes('C/D')
  assert.ok(first)
  assert.equal(first.hands, 'both')
  assert.equal(written(first.left.map(({ pitch }) => pitch)), 'D4')
  assert.equal(written(first.right.map(({ pitch }) => pitch)), 'C5 E5 G5')
})

test('a thirteenth is split so that neither hand spans over an octave', () => {
  const [first] = shapes('C13')
  assert.ok(first)
  assert.equal(written(first.left.map(({ pitch }) => pitch)), 'C4 E4 G4')
  assert.equal(fingers(first.left), '5 3 1')
  assert.equal(written(first.right.map(({ pitch }) => pitch)), 'Bb4 D5 A5')
})

test('no hand has more notes of a shape than fingers, and each note has its own', () => {
  for (const symbol of ['C9', 'C11', 'C13', 'Cmaj13', 'Cm11', 'C6/9']) {
    for (const { left, right } of shapes(symbol)) {
      for (const part of [left, right]) {
        const own = new Set(part.map(({ finger }) => finger))
        assert.equal(
          own.size,
          part.length,
          `${symbol} ${written(part.map(({ pitch }) => pitch))}`,
        )
        assert.ok(!own.has(undefined))
      }
    }
  }
})

test('the keyboard starts at F when two octaves from C are too few', () => {
  const start = (symbol: string) =>
    shapes(symbol).map(({ pitches }) => keyboardStart(pitches))
  assert.deepEqual(start('C'), [60, 60, 60])
  // B4 to C#6 runs past the B a keyboard from C4 ends on.
  assert.equal(start('B9')[0], 65)
})

test('notes far apart come together above the lowest, each once', () => {
  const spread: Pitch[] = [
    { step: 'E', alter: 0, octave: 6 },
    { step: 'C', alter: 0, octave: 2 },
    { step: 'D', alter: 0, octave: 4 },
    { step: 'C', alter: 0, octave: 5 },
  ]
  assert.equal(written(closePosition(spread)), 'C2 D2 E2')
})
