// The small values of a score, read from their MusicXML elements. Each is
// undefined when the element holds nothing the model can use.

import {
  type Alter,
  type Clef,
  type Duration,
  type DurationBase,
  type KeySignature,
  type NoteValue,
  type Pitch,
  type TimeSignature,
} from '../model.ts'
import { STEPS } from '../pitch.ts'
import { DURATION_BASES, durationTicks, quartersIn } from '../ticks.ts'
import {
  child,
  childNumber,
  childrenNamed,
  childText,
  type XmlElement,
} from './xml.ts'

const DOT_COUNTS = [0, 1, 2] as const
const OCTAVES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
const ALTERS = [-2, -1, 0, 1, 2] as const

export function readBase(name: string | undefined): DurationBase | undefined {
  return DURATION_BASES.find((base) => base === name)
}

export function readDots(count: number): 0 | 1 | 2 | undefined {
  return DOT_COUNTS.find((dots) => dots === count)
}

// The one plain or dotted note value that lasts this long.
export function valueLasting(ticks: number): Duration | undefined {
  return DURATION_BASES.flatMap((base) =>
    DOT_COUNTS.map((dots) => ({ base, dots })),
  ).find((duration) => durationTicks(duration) === ticks)
}

// An alteration as whole semitones, a quarter tone taken towards the
// natural.
export function wholeAlter(alter: number): Alter {
  const whole = Math.max(-2, Math.min(2, Math.trunc(alter)))
  return ALTERS.find((candidate) => candidate === whole) ?? 0
}

// A `pitch`, or with the prefix `tuning-` the pitch of an open string.
export function readPitch(
  parent: XmlElement,
  prefix: '' | 'tuning-' = '',
): Pitch | undefined {
  const stepName = childText(parent, `${prefix}step`)
  const step = STEPS.find((candidate) => candidate === stepName)
  const octave = childNumber(parent, `${prefix}octave`)
  // MusicXML counts octaves from 0 to 9, further than any instrument goes.
  if (!step || octave === undefined || !OCTAVES.includes(octave)) {
    return undefined
  }
  const alter = wholeAlter(childNumber(parent, `${prefix}alter`) ?? 0)
  return { step, alter, octave }
}

export function readKey(key: XmlElement): KeySignature | undefined {
  const fifths = childNumber(key, 'fifths')
  if (fifths === undefined || !Number.isInteger(fifths)) return undefined
  if (Math.abs(fifths) > 7) return undefined
  return {
    fifths,
    mode: childText(key, 'mode') === 'minor' ? 'minor' : 'major',
  }
}

// A time signature. One made of several, such as 3+2/8 or 2/4+3/8, is
// added up.
export function readTime(time: XmlElement): TimeSignature | undefined {
  const beatTypes = childrenNamed(time, 'beat-type').map((type) =>
    Number(type.text),
  )
  const beatType = Math.max(...beatTypes)
  let beats = 0
  childrenNamed(time, 'beats').forEach((group, index) => {
    const ownType = beatTypes[index] ?? NaN
    for (const count of group.text.split('+')) {
      beats += (Number(count) * beatType) / ownType
    }
  })
  const isUsable =
    Number.isInteger(beats) &&
    beats > 0 &&
    [1, 2, 4, 8, 16, 32, 64].includes(beatType)
  return isUsable ? { beats, beatType } : undefined
}

// The treble clef whose notes sound that many octaves from where a plain
// one would put them.
function trebleSounding(octaves: number): Clef {
  if (octaves === -1) return 'treble8vb'
  return octaves === 1 ? 'treble8va' : 'treble'
}

// The nearest clef the model has, and whether it is the file's own.
// `soundsOctaves` is how the part sounds against how it is written, when
// the file says so by transposing it: -1 for a guitar, 1 for a soprano
// recorder. A plain G clef on such a part is the octave clef that keeps
// the notes on the staff lines they were written on.
export function readClef(
  clef: XmlElement,
  soundsOctaves: -1 | 0 | 1,
): { clef: Clef; isExact: boolean } {
  const sign = childText(clef, 'sign')
  const octaveChange = childNumber(clef, 'clef-octave-change') ?? 0
  if (sign === 'G') {
    const line = childNumber(clef, 'line') ?? 2
    const octaves = octaveChange === 0 ? soundsOctaves : octaveChange
    const treble = trebleSounding(octaves)
    return {
      clef: treble,
      isExact: line === 2 && (treble !== 'treble' || octaveChange === 0),
    }
  }
  if (sign === 'F') {
    const line = childNumber(clef, 'line') ?? 4
    return { clef: 'bass', isExact: line === 4 && octaveChange === 0 }
  }
  // A C clef on a low line reads nearer treble, and on a high one (the
  // tenor clef) nearer bass.
  const isHighLine = sign === 'C' && (childNumber(clef, 'line') ?? 3) > 3
  return {
    clef: isHighLine ? 'bass' : trebleSounding(soundsOctaves),
    isExact: false,
  }
}

// The note a metronome mark is given in and how many quarter notes a
// minute it comes to, or undefined when it gives no number.
export function readMetronome(
  metronome: XmlElement,
): { value: number; beat: NoteValue } | undefined {
  const base = readBase(childText(metronome, 'beat-unit'))
  const dots = readDots(childrenNamed(metronome, 'beat-unit-dot').length)
  const perMinute = /\d+(\.\d+)?/.exec(childText(metronome, 'per-minute') ?? '')
  if (!base || dots === undefined || !perMinute) return undefined
  const beat = { base, dots }
  const value = Number(perMinute[0]) * quartersIn(beat)
  return value > 0 ? { value, beat } : undefined
}

// No repeat is played this often. A number past it is a misreading, and
// would have the score played that many times.
const MOST_PASSES = 99

// The passes an `ending` is for, from a number such as "1, 2".
export function readPasses(ending: XmlElement): number[] {
  const numbers = ending.attributes['number']?.match(/\d+/g) ?? []
  return numbers.map(Number).filter((pass) => pass >= 1 && pass <= MOST_PASSES)
}

export function hasChild(parent: XmlElement, name: string): boolean {
  return child(parent, name) !== undefined
}
