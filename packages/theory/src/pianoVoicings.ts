// A chord of a piano played another way than in its inversions, and turned from
// one of them to the next.

import { MIDDLE_C, midiNumber, type Pitch } from '@gakufu/core'
import { buildChord, spareTone, type Chord } from './chord.ts'
import {
  fitsKeyboard,
  sharedByHands,
  stackFrom,
  type PianoShape,
} from './piano.ts'
import {
  lowToHigh,
  moveOctaves,
  pitchAtOrAbove,
  semitoneOf,
  type PitchClass,
} from './pitchClass.ts'

// A chord over one of its own tones, as it is from its root: C for C/E. One over
// another bass is no such chord without it, and stays.
export function fromRoot(chord: Chord): Chord {
  const isOwnBass = chord.tones.some(
    (tone) => semitoneOf(tone) === semitoneOf(chord.bass),
  )
  return isOwnBass ? buildChord(chord.root, chord.quality) : chord
}

// A wider way to play a chord than its inversions, by the name players have for
// it.
export type PianoVoicing = Omit<PianoShape, 'inversion'> & { name: string }

// The usual wider ways to play a chord from its root, as far as two hands reach
// that share them. A chord over another bass has none of its own.
export function pianoVoicings(chord: Chord): PianoVoicing[] {
  const { tones, quality } = chord
  const [root, ...others] = tones
  if (!root || semitoneOf(chord.bass) !== semitoneOf(root)) return []
  const fifth = tones[quality.degrees.findIndex((degree) => /5$/.test(degree))]
  const spare = spareTone(chord)
  const [one, two, three, four] = tones
  const ways: { name: string; tones: PitchClass[] | undefined }[] = [
    // The third goes over all the rest, a tenth from the root.
    {
      name: 'Spread',
      tones: fifth && [
        root,
        fifth,
        ...others.filter((tone) => tone !== fifth).toReversed(),
      ],
    },
    {
      name: 'With the octave',
      tones: tones.length === 3 ? [...tones, root] : undefined,
    },
    // The second note from the top of four goes under them.
    {
      name: 'Drop 2',
      tones:
        one && two && three && four && tones.length === 4
          ? [three, one, two, four]
          : undefined,
    },
    {
      name: 'Without the fifth',
      tones: spare && tones.filter((tone) => tone !== spare),
    },
  ]
  return ways
    .flatMap(({ name, tones: names }) => {
      if (!names) return []
      const pitches = stackFrom(names, MIDDLE_C)
      return [{ name, pitches, ...sharedByHands(pitches) }]
    })
    .filter(({ pitches }) => fitsKeyboard(pitches))
}

// Some notes in the octave that brings them nearest to others.
export function movedNear(pitches: Pitch[], others: Pitch[]): Pitch[] {
  if (pitches.length === 0 || others.length === 0) return pitches
  const middle = (notes: Pitch[]) => {
    const midis = notes.map(midiNumber)
    return (Math.min(...midis) + Math.max(...midis)) / 2
  }
  const octaves = Math.round((middle(others) - middle(pitches)) / 12)
  return pitches.map((pitch) => moveOctaves(pitch, octaves))
}

// A chord turned to its next inversion, or to the last one: its lowest note goes
// over the others, or its highest under them, however wide it lies. Where one
// name is at both ends, as in C E G C, the note beside the end goes there.
export function turnChord(pitches: Pitch[], by: 1 | -1): Pitch[] {
  const upward = lowToHigh(pitches)
  const [end, ...others] = by === 1 ? upward : upward.toReversed()
  const far = others.at(-1)
  if (!end || !far) return pitches
  const [beside] = others
  const isSameName = semitoneOf(end) === semitoneOf(far)
  const turned = isSameName && beside && beside !== far ? beside : end
  const past = midiNumber(far) + (by === 1 ? 1 : -12)
  return lowToHigh([...others, pitchAtOrAbove(turned, past)])
}
