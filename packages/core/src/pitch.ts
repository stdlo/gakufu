import type { Alter, KeySignature, Pitch, Step } from './model.ts'

export const STEPS: Step[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const STEP_SEMITONES: Record<Step, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
}
const SHARP_ORDER: Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
const FLAT_ORDER: Step[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F']

// Middle C, C4, is MIDI note 60.
export function midiNumber(pitch: Pitch): number {
  return (pitch.octave + 1) * 12 + STEP_SEMITONES[pitch.step] + pitch.alter
}

// A pitch's place on the staff, counted in steps from C0, whatever its
// accidental.
export function staffPosition(pitch: Pick<Pitch, 'step' | 'octave'>): number {
  return pitch.octave * 7 + STEPS.indexOf(pitch.step)
}

function naturalAt(position: number): { step: Step; octave: number } {
  const index = ((position % 7) + 7) % 7
  const step = STEPS[index]
  if (!step) throw new RangeError(`No step at staff position ${position}`)
  return { step, octave: Math.floor(position / 7) }
}

function isAlter(value: number): value is Alter {
  return Number.isInteger(value) && value >= -2 && value <= 2
}

// The pitch that sounds as `midi` written at a staff position. When that
// would take more than a double sharp or flat, it moves to the staff
// position where it doesn't.
function spell(position: number, midi: number): Pitch {
  for (const candidate of [position, position + 1, position - 1]) {
    const natural = naturalAt(candidate)
    const alter = midi - midiNumber({ ...natural, alter: 0 })
    if (isAlter(alter)) return { ...natural, alter }
  }
  throw new RangeError(`MIDI note ${midi} can't be written near ${position}`)
}

// The sharp or flat a key signature puts on a step.
export function keyAlter(key: KeySignature, step: Step): Alter {
  if (key.fifths > 0 && SHARP_ORDER.slice(0, key.fifths).includes(step)) {
    return 1
  }
  if (key.fifths < 0 && FLAT_ORDER.slice(0, -key.fifths).includes(step)) {
    return -1
  }
  return 0
}

// A pitch moved up or down the staff by steps, landing on the note the
// key has there.
export function stepInKey(
  pitch: Pitch,
  steps: number,
  key: KeySignature,
): Pitch {
  const natural = naturalAt(staffPosition(pitch) + steps)
  return { ...natural, alter: keyAlter(key, natural.step) }
}

// The pitch named `step` that lies nearest a reference pitch: at most a
// fourth away, as notes are typed one after another.
export function nearestOctave(
  step: Step,
  alter: Alter,
  reference: Pitch,
): Pitch {
  const from = staffPosition(reference)
  const same = staffPosition({ step, octave: reference.octave })
  const position =
    [same - 7, same, same + 7].find(
      (candidate) => Math.abs(candidate - from) <= 3,
    ) ?? same
  return { ...naturalAt(position), alter }
}

// How far to move a pitch: steps on the staff, and semitones in sound. A
// major third up is 2 steps and 4 semitones.
export type Interval = { steps: number; semitones: number }

export function transposePitch(pitch: Pitch, interval: Interval): Pitch {
  return spell(
    staffPosition(pitch) + interval.steps,
    midiNumber(pitch) + interval.semitones,
  )
}

// How many sharps an interval adds to a key signature (negative adds
// flats): a fifth up adds one, a fourth up takes one away.
function fifthsAdded(interval: Interval): number {
  return 7 * interval.semitones - 12 * interval.steps
}

// The same distance in sound, written one staff step further.
function respelled(interval: Interval, direction: 1 | -1): Interval {
  return { steps: interval.steps + direction, semitones: interval.semitones }
}

// The interval that moves a key by a number of semitones and lands on the
// key with the fewest sharps or flats: C major up one semitone goes to D
// flat (five flats), not C sharp (seven sharps). A tie goes to sharps on
// the way up and flats on the way down.
export function intervalForSemitones(
  semitones: number,
  key: KeySignature,
): Interval {
  const steps = Math.round((semitones * 7) / 12)
  const candidates = [steps - 1, steps, steps + 1].map((candidate) => ({
    steps: candidate,
    semitones,
  }))
  const preferSharps = semitones >= 0
  let best: Interval | undefined
  let bestFifths = Infinity
  for (const candidate of candidates) {
    const fifths = key.fifths + fifthsAdded(candidate)
    const better =
      Math.abs(fifths) < Math.abs(bestFifths) ||
      (Math.abs(fifths) === Math.abs(bestFifths) && fifths > 0 === preferSharps)
    if (better) {
      best = candidate
      bestFifths = fifths
    }
  }
  if (!best) throw new RangeError(`No interval for ${semitones} semitones`)
  return best
}

// A key signature moved by an interval. Past seven sharps or flats there
// is no signature to write, so `fits` is false and the caller picks the
// interval's other spelling.
export function transposeKey(
  key: KeySignature,
  interval: Interval,
): { key: KeySignature; fits: boolean } {
  const fifths = key.fifths + fifthsAdded(interval)
  return { key: { ...key, fifths }, fits: Math.abs(fifths) <= 7 }
}

// The spelling of an interval that keeps every one of these keys within
// seven sharps or flats, when one exists.
export function intervalFittingKeys(
  interval: Interval,
  keys: KeySignature[],
): Interval {
  const fitsAll = (candidate: Interval) =>
    keys.every((key) => transposeKey(key, candidate).fits)
  return (
    [interval, respelled(interval, 1), respelled(interval, -1)].find(fitsAll) ??
    interval
  )
}

export const ACCIDENTAL_TEXT: Record<Alter, string> = {
  '-2': 'bb',
  '-1': 'b',
  '0': '',
  '1': '#',
  '2': '##',
}

// The note a text such as "F#m7" starts with, in octave 4, and how many
// characters name it.
export function parsePitchClass(
  text: string,
): { pitch: Pitch; length: number } | undefined {
  const match = /^([A-G])(##|bb|#|b)?/.exec(text)
  const step = STEPS.find((candidate) => candidate === match?.[1])
  if (!match || !step) return undefined
  const alter =
    ([-2, -1, 0, 1, 2] as const).find(
      (candidate) => ACCIDENTAL_TEXT[candidate] === (match[2] ?? ''),
    ) ?? 0
  return { pitch: { step, alter, octave: 4 }, length: match[0].length }
}

function transposePitchClass(text: string, interval: Interval): string {
  const parsed = parsePitchClass(text)
  if (!parsed) return text
  const moved = transposePitch(parsed.pitch, interval)
  return moved.step + ACCIDENTAL_TEXT[moved.alter] + text.slice(parsed.length)
}

// A chord symbol such as "F#m7/C#" with its root and bass moved by an
// interval. Text that names no chord comes back unchanged.
export function transposeChordSymbol(
  symbol: string,
  interval: Interval,
): string {
  const [chord = '', bass] = symbol.split('/')
  const moved = transposePitchClass(chord, interval)
  return bass === undefined
    ? moved
    : `${moved}/${transposePitchClass(bass, interval)}`
}
