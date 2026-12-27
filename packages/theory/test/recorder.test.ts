import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parsePitchClass, type Clef, type Pitch } from '@gakufu/core'
import {
  parseChord,
  pitchClassName,
  recorderArpeggio,
  recorderNote,
  soundedOnRecorder,
  type Fingering,
  type Recorder,
} from '../src/index.ts'

const SOPRANO: Recorder = { size: 'soprano', system: 'baroque' }
const ALTO: Recorder = { size: 'alto', system: 'baroque' }
const GERMAN_SOPRANO: Recorder = { size: 'soprano', system: 'german' }
const GERMAN_ALTO: Recorder = { size: 'alto', system: 'german' }

function pitch(text: string): Pitch {
  const parsed = parsePitchClass(text)
  assert.ok(parsed)
  return { ...parsed.pitch, octave: Number(text.slice(parsed.length)) }
}

function name(note: Pitch): string {
  return pitchClassName(note) + note.octave
}

// The thumb, then holes 1 to 7: x closed, o open, and / half.
function marks({ thumb, holes }: Fingering): string {
  const mark = { closed: 'x', open: 'o', half: '/' }
  return [thumb, ...holes].map((hole) => mark[hole]).join('')
}

function fingerings(text: string, recorder: Recorder): string[] {
  return recorderNote(pitch(text), recorder).fingerings.map(marks)
}

test('notes are fingered as the charts print them', () => {
  const printed = [
    ['C5', SOPRANO, 'xxxxxxxx'],
    ['F5', SOPRANO, 'xxxxxoxx'],
    ['G#5', SOPRANO, 'xxxoxx/o'],
    ['A5', SOPRANO, 'xxxooooo'],
    ['E6', SOPRANO, '/xxxxxoo'],
    ['D7', SOPRANO, '/xoxxoxo'],
    ['F4', ALTO, 'xxxxxxxx'],
    ['Bb4', ALTO, 'xxxxxoxx'],
    ['C5', ALTO, 'xxxxoooo'],
    ['F5', ALTO, 'xoxooooo'],
    ['G6', ALTO, '/xoxxoxo'],
    ['F5', GERMAN_SOPRANO, 'xxxxxooo'],
    ['F#5', GERMAN_SOPRANO, 'xxxxoxxx'],
    ['D7', GERMAN_SOPRANO, '/xoxxoxo'],
    ['Bb4', GERMAN_ALTO, 'xxxxxooo'],
    ['B4', GERMAN_ALTO, 'xxxxoxxx'],
  ] as const
  for (const [note, recorder, holes] of printed) {
    const about = `${note} on ${recorder.system} ${recorder.size}`
    assert.equal(fingerings(note, recorder)[0], holes, about)
  }
})

test("the chart's octaves turn over at the instrument's lowest note", () => {
  // The chart writes an alto's E as octave 1 and the F above as octave 2:
  // E5 and F5, a semitone apart.
  assert.equal(fingerings('E5', ALTO)[0], 'xxoooooo')
  assert.equal(fingerings('F5', ALTO)[0], 'xoxooooo')
})

test('baroque charts have every semitone of two octaves and a note', () => {
  const soprano =
    'C5 C#5 D5 D#5 E5 F5 F#5 G5 G#5 A5 A#5 B5 ' +
    'C6 C#6 D6 D#6 E6 F6 F#6 G6 G#6 A6 A#6 B6 C7 C#7 D7'
  const alto =
    'F4 F#4 G4 G#4 A4 A#4 B4 C5 C#5 D5 D#5 E5 ' +
    'F5 F#5 G5 G#5 A5 A#5 B5 C6 C#6 D6 D#6 E6 F6 F#6 G6'
  for (const note of soprano.split(' ')) {
    assert.equal(recorderNote(pitch(note), SOPRANO).problem, undefined, note)
  }
  for (const note of alto.split(' ')) {
    assert.equal(recorderNote(pitch(note), ALTO).problem, undefined, note)
  }
})

test('a sharp and the flat that sounds like it share a fingering', () => {
  assert.deepEqual(fingerings('Bb5', SOPRANO), fingerings('A#5', SOPRANO))
})

test('an alternative comes after the usual fingering', () => {
  assert.deepEqual(fingerings('B5', SOPRANO), ['xxoooooo', 'xoxxoooo'])
})

test('the one note played with the end stopped says so', () => {
  const [stopped] = recorderNote(pitch('C#7'), SOPRANO).fingerings
  const [free] = recorderNote(pitch('D7'), SOPRANO).fingerings
  assert.equal(stopped?.bellClosed, true)
  assert.equal(free?.bellClosed, false)
})

test('a note off either end gets the nearest octave that is on it', () => {
  const offered = (note: string, recorder: Recorder) => {
    const { problem, played } = recorderNote(pitch(note), recorder)
    return [problem, name(played)]
  }
  assert.deepEqual(offered('B4', SOPRANO), ['too low', 'B5'])
  assert.deepEqual(offered('C3', SOPRANO), ['too low', 'C5'])
  assert.deepEqual(offered('D#7', SOPRANO), ['too high', 'D#6'])
  assert.deepEqual(offered('E4', ALTO), ['too low', 'E5'])
  assert.deepEqual(offered('G#6', ALTO), ['too high', 'G#5'])
})

test('a recorder plays what its player reads on each staff', () => {
  const sounded = (note: string, recorder: Recorder, clef: Clef) =>
    name(soundedOnRecorder(pitch(note), recorder, clef))
  assert.equal(sounded('C4', SOPRANO, 'treble'), 'C5')
  assert.equal(sounded('C5', SOPRANO, 'treble8va'), 'C5')
  assert.equal(sounded('F4', ALTO, 'treble'), 'F4')
  // A guitar's staff shows its notes an octave above where they sound.
  assert.equal(sounded('C4', SOPRANO, 'treble8vb'), 'C6')
  assert.equal(sounded('C4', ALTO, 'treble8vb'), 'C5')
  // An alto reading a soprano's page plays an octave below the soprano.
  assert.equal(sounded('C6', ALTO, 'treble8va'), 'C5')
  assert.equal(sounded('C3', SOPRANO, 'bass'), 'C3')
})

test('a note the German chart leaves out is not filled in', () => {
  const soprano = recorderNote(pitch('C#7'), GERMAN_SOPRANO)
  assert.equal(soprano.problem, 'not in the chart')
  assert.equal(name(soprano.played), 'C#6')
  const alto = recorderNote(pitch('F#6'), GERMAN_ALTO)
  assert.equal(alto.problem, 'not in the chart')
})

test("a chord climbs from its bass in the recorder's lowest octave", () => {
  const arpeggio = (symbol: string, recorder: Recorder) => {
    const chord = parseChord(symbol)
    assert.ok(chord)
    return recorderArpeggio(chord, recorder).map(name).join(' ')
  }
  assert.equal(arpeggio('C', SOPRANO), 'C5 E5 G5')
  assert.equal(arpeggio('C', ALTO), 'C5 E5 G5')
  assert.equal(arpeggio('F', ALTO), 'F4 A4 C5')
  assert.equal(arpeggio('C/E', SOPRANO), 'E5 G5 C6')
})
