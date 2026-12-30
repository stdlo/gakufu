import type { Alter, KeySignature, Note, Pitch, Step } from './model.ts'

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
export const SHARP_ORDER: Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
const FLAT_ORDER: Step[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F']

export const MIDDLE_C = 60

// The MIDI note of a pitch.
export function midiNumber(pitch: Pitch): number {
  return (pitch.octave + 1) * 12 + STEP_SEMITONES[pitch.step] + pitch.alter
}

// Whether two notes of a chord are one note written twice. A guitar sounds the
// same pitch on two strings.
export function isSameNote(a: Note, b: Note): boolean {
  const areOnTwoStrings =
    a.string !== undefined && b.string !== undefined && a.string !== b.string
  return (
    midiNumber(a) === midiNumber(b) && a.step === b.step && !areOnTwoStrings
  )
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
  throw new RangeError(`MIDI note ${midi} can’t be written near ${position}`)
}

export const NO_SHARPS_OR_FLATS: KeySignature = { fifths: 0, mode: 'major' }

// The pitch a MIDI note is written as in a key: the key's own note for
// it when it has one (E sharp in F sharp major), a natural when it is
// one, and otherwise a sharp, or a flat in a key with flats.
export function pitchFromMidi(midi: number, key: KeySignature): Pitch {
  const pitchClass = ((midi % 12) + 12) % 12
  const spelled = (step: Step, alter: Alter): Pitch | undefined => {
    const semitones = STEP_SEMITONES[step] + alter
    if ((((semitones - pitchClass) % 12) + 12) % 12 !== 0) return undefined
    return { step, alter, octave: (midi - semitones) / 12 - 1 }
  }
  const alters: Alter[] = key.fifths < 0 ? [0, -1] : [0, 1]
  const candidates = [
    ...STEPS.map((step) => spelled(step, keyAlter(key, step))),
    ...alters.flatMap((alter) => STEPS.map((step) => spelled(step, alter))),
  ]
  const pitch = candidates.find((candidate) => candidate !== undefined)
  if (!pitch) throw new RangeError(`No pitch for MIDI note ${midi}`)
  return pitch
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
// flat (five flats), not C sharp (seven sharps). A tie stays on the
// key's own side, sharps or flats; from a key with neither it goes to
// sharps on the way up and flats on the way down.
export function intervalForSemitones(
  semitones: number,
  key: KeySignature,
): Interval {
  const steps = Math.round((semitones * 7) / 12)
  const candidates = [steps - 1, steps, steps + 1].map((candidate) => ({
    steps: candidate,
    semitones,
  }))
  const preferSharps = key.fifths === 0 ? semitones >= 0 : key.fifths > 0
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

const ACCIDENTALS: [string, Alter][] = [
  ['##', 2],
  ['bb', -2],
  ['#', 1],
  ['b', -1],
  ['♯', 1],
  ['♭', -1],
]

// The note name a text starts with, such as the "F#" of "F#m7", as a
// pitch in octave 4, and how many characters it took.
export function parsePitchClass(
  text: string,
): { pitch: Pitch; length: number } | undefined {
  const step = STEPS.find((candidate) => text.startsWith(candidate))
  if (!step) return undefined
  const sign = ACCIDENTALS.find(([symbol]) => text.startsWith(symbol, 1))
  return {
    pitch: { step, alter: sign?.[1] ?? 0, octave: 4 },
    length: 1 + (sign?.[0].length ?? 0),
  }
}

// What may follow a chord's root: "m7", "maj7", "sus4", "7b9", "6/9",
// "(add9)". Text that isn't made of these, such as the "ine" of "Fine",
// is not a chord.
const CHORD_QUALITY =
  /^(maj|Maj|ma|min|Min|mi|dim|aug|sus|add|alt|omit|no|[mM+°øoΔ-]|[#b♯♭]|\d|[()/,]|\s)*$/

// A pitch as a key writes it, where the key has it. One that it has not is as
// it is, but for a note that has a plainer name: a white key of the piano, or
// one with a double sharp or flat.
function asInKey(pitch: Pitch, key: KeySignature): Pitch {
  const written = pitchFromMidi(midiNumber(pitch), key)
  const isInKey = keyAlter(key, written.step) === written.alter
  const isPlainer = written.alter === 0 || Math.abs(pitch.alter) > 1
  return isInKey || isPlainer ? written : pitch
}

function transposePitchClass(
  text: string,
  interval: Interval,
  key: KeySignature | undefined,
): string {
  const parsed = parsePitchClass(text)
  if (!parsed) return text
  const by = transposePitch(parsed.pitch, interval)
  const moved = key ? asInKey(by, key) : by
  return moved.step + ACCIDENTAL_TEXT[moved.alter] + text.slice(parsed.length)
}

// The chord and the bass of a symbol such as "F#m7/C#", or undefined for
// text that is not written as a chord.
function chordAndBass(
  symbol: string,
): { chord: string; bass: string | undefined } | undefined {
  // The part after the last slash is a bass note when it is a note name
  // and nothing else; in "C6/9" it is part of the chord.
  const slash = symbol.lastIndexOf('/')
  const bassText = slash === -1 ? '' : symbol.slice(slash + 1)
  const hasBass = parsePitchClass(bassText)?.length === bassText.length
  const chord = hasBass ? symbol.slice(0, slash) : symbol
  const root = parsePitchClass(chord)
  return root && CHORD_QUALITY.test(chord.slice(root.length))
    ? { chord, bass: hasBass ? bassText : undefined }
    : undefined
}

// Whether a text is written as a chord symbol is: a root and what may
// follow one, whether or not anyone knows such a chord. "Dadd4" and "C2"
// are, and "Coda" is not.
export function isWrittenAsChord(text: string): boolean {
  return chordAndBass(text) !== undefined
}

// A chord symbol such as "F#m7/C#" with its root and bass moved by an
// interval, and spelled for the key it is now in where that is given. Text that
// names no chord comes back unchanged.
export function transposeChordSymbol(
  symbol: string,
  interval: Interval,
  key?: KeySignature,
): string {
  const parts = chordAndBass(symbol)
  if (!parts) return symbol
  const moved = transposePitchClass(parts.chord, interval, key)
  return parts.bass === undefined
    ? moved
    : `${moved}/${transposePitchClass(parts.bass, interval, key)}`
}
