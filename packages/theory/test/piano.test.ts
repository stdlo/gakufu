import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parsePitchClass, type Pitch } from '@gakufu/core'
import {
  closePosition,
  inversionsOf,
  keyboardStart,
  parseChord,
  movedNear,
  pianoShapes,
  pianoVoicings,
  pitchClassName,
  tonesIn,
  turnChord,
  type PianoShape,
} from '../src/index.ts'

function shapes(symbol: string): PianoShape[] {
  const chord = parseChord(symbol)
  assert.ok(chord)
  return pianoShapes(chord)
}

// Notes given as 'C4 Eb4'.
function read(text: string): Pitch[] {
  return text.split(' ').map((name) => {
    const pitch = parsePitchClass(name)?.pitch
    assert.ok(pitch)
    return { ...pitch, octave: Number(name.at(-1)) }
  })
}

function voicings(symbol: string): [string, string][] {
  const chord = parseChord(symbol)
  assert.ok(chord)
  return pianoVoicings(chord).map(({ name, pitches }) => [
    name,
    written(pitches),
  ])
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

test('a triad is spread with its third on top, or has its root again an octave up', () => {
  assert.deepEqual(voicings('F'), [
    ['Spread', 'F4 C5 A5'],
    ['With the octave', 'F4 A4 C5 F5'],
  ])
})

test('a seventh is spread, dropped, or goes without its fifth', () => {
  assert.deepEqual(voicings('Cmaj7'), [
    ['Spread', 'C4 G4 B4 E5'],
    ['Drop 2', 'G4 C5 E5 B5'],
    ['Without the fifth', 'C4 E4 B4'],
  ])
})

test('a chord does not go without a fifth that makes it what it is', () => {
  assert.deepEqual(
    voicings('Cm7b5').map(([name]) => name),
    ['Spread', 'Drop 2'],
  )
})

test('a wider voicing is shared so that each hand has a finger for each of its notes', () => {
  const chord = parseChord('C7')
  assert.ok(chord)
  const [spread] = pianoVoicings(chord)
  assert.ok(spread)
  assert.equal(spread.hands, 'both')
  assert.equal(written(spread.left.map(({ pitch }) => pitch)), 'C4')
  assert.equal(written(spread.right.map(({ pitch }) => pitch)), 'G4 Bb4 E5')
  assert.equal(fingers(spread.right), '1 2 5')
})

test('a chord written without its fifth has no voicing with one, and keeps its spelling', () => {
  const chord = parseChord('C7')
  assert.ok(chord)
  const tones = tonesIn(chord, read('C4 E4 A#4'))
  assert.deepEqual(
    pianoVoicings(chord, tones).map(({ name, pitches }) => [
      name,
      written(pitches),
    ]),
    [['With the octave', 'C4 E4 A#4 C5']],
  )
})

test('a chord over another bass has no wider voicing of its own', () => {
  assert.deepEqual(voicings('C/D'), [])
})

test('a chord turned goes through its inversions up or down the keys', () => {
  const up = (text: string) => written(turnChord(read(text), 1))
  const down = (text: string) => written(turnChord(read(text), -1))
  assert.equal(up('C4 E4 G4'), 'E4 G4 C5')
  assert.equal(up('E4 G4 C5'), 'G4 C5 E5')
  assert.equal(down('C4 E4 G4'), 'G3 C4 E4')
  assert.equal(down('G4 A4 C5 E5'), 'E4 G4 A4 C5')
  // Spread over more than an octave, it stays spread.
  assert.equal(up('C3 G3 E4'), 'G3 E4 C5')
})

test('the inversions of a written chord are its own notes turned, from the root up wherever it starts', () => {
  const inversions = (symbol: string, notes: string) => {
    const chord = parseChord(symbol)
    assert.ok(chord)
    return inversionsOf(chord, read(notes)).map(({ inversion, pitches }) => [
      inversion,
      written(pitches),
    ])
  }
  assert.deepEqual(inversions('C', 'E4 G4 C5'), [
    [0, 'C5 E5 G5'],
    [1, 'E4 G4 C5'],
    [2, 'G4 C5 E5'],
  ])
  // It has no fifth, and the seventh is spelled as it is written.
  assert.deepEqual(inversions('C7', 'C4 E4 A#4'), [
    [0, 'C4 E4 A#4'],
    [1, 'E4 A#4 C5'],
    [3, 'A#4 C5 E5'],
  ])
  assert.deepEqual(inversions('C', 'C4 E4 G4 C5'), [
    [0, 'C4 E4 G4 C5'],
    [1, 'E4 G4 C5 E5'],
    [2, 'G4 C5 E5 G5'],
  ])
  assert.deepEqual(inversions('C/D', 'D4 C5 E5 G5').at(-1), [-1, 'D4 C5 E5 G5'])
})

test('a chord with its lowest note again on top has the next one there when it is turned', () => {
  assert.equal(written(turnChord(read('C4 E4 G4 C5'), 1)), 'E4 G4 C5 E5')
  assert.equal(written(turnChord(read('C4 E4 G4 C5'), -1)), 'G3 C4 E4 G4')
  assert.equal(written(turnChord(read('C4 C5'), 1)), 'C5 C6')
})

test('another way to play a chord is put in the octave nearest to it', () => {
  assert.equal(
    written(movedNear(read('G4 C5 E5'), read('C3 E3 G3'))),
    'G2 C3 E3',
  )
  assert.equal(written(movedNear(read('G4 C5 E5'), [])), 'G4 C5 E5')
})
