// What the open strings of a tab are tuned to. Tunings are the lowest string
// first, as the model has them.

import { STANDARD_GUITAR_TUNING } from '../model.ts'
import type { Reporter } from '../musicxml/report.ts'
import { midiNumber, parsePitchClass } from '../pitch.ts'
import type { StringLine } from './systems.ts'

// What the strings are when nothing says, by how many there are: a bass of
// four or five strings, and guitars of six, seven, and eight.
const USUAL_TUNINGS: Record<number, number[]> = {
  4: [28, 33, 38, 43],
  5: [23, 28, 33, 38, 43],
  6: STANDARD_GUITAR_TUNING,
  7: [35, ...STANDARD_GUITAR_TUNING],
  8: [30, 35, ...STANDARD_GUITAR_TUNING],
}

// Instruments whose lowest line is not their lowest string.
const REENTRANT_TUNINGS: Record<string, number[]> = {
  GCEA: [67, 60, 64, 69],
  GDGBD: [67, 50, 55, 59, 62],
}

const NAMED_TUNINGS: [RegExp, string][] = [
  [/\bdouble drop(ped)?[ -]?d\b/i, 'D A D G B D'],
  [/\bdrop(ped)?[ -]?d\b/i, 'D A D G B E'],
  [/\bdrop(ped)?[ -]?c\b/i, 'C G C F A D'],
  [/\bopen[ -]?g\b/i, 'D G D G B D'],
  [/\bopen[ -]?d\b/i, 'D A D F# A D'],
  [/\bopen[ -]?e\b/i, 'E B E G# B E'],
  [/\bdadgad\b/i, 'D A D G A D'],
]

export function usualTuning(strings: number): number[] {
  return [...(USUAL_TUNINGS[strings] ?? STANDARD_GUITAR_TUNING)]
}

// How far open strings lie above standard tuning, when all six are moved
// alike, as by a capo or by tuning the whole guitar down.
export function semitonesAboveStandard(open: number[]): number | undefined {
  const [lowest = 0] = open
  const [standardLowest = 0] = STANDARD_GUITAR_TUNING
  const moved = lowest - standardLowest
  const isMovedAlike =
    open.length === STANDARD_GUITAR_TUNING.length &&
    STANDARD_GUITAR_TUNING.every((note, i) => note + moved === open[i])
  return isMovedAlike ? moved : undefined
}

// How far a guitar sounds above the chords its player names. Over a capo, or
// with every string tuned down alike, a chord has the name of the shape that
// is held: a G over a capo at 2 is an A.
export function semitonesAboveNames({
  tuning,
  capo,
}: {
  tuning: number[]
  capo: number
}): number {
  return semitonesAboveStandard(tuning.map((open) => open + capo)) ?? capo
}

// How many semitones a string may be from its usual note.
const FURTHEST = 9

// The tuning with these names: each string in the octave that is nearest to
// what it usually is, and none as high as the next. Names that no instrument
// here is tuned to give none.
function tuningNamed(names: string[]): number[] | undefined {
  const letters = names.map(
    (name) => name.slice(0, 1).toUpperCase() + name.slice(1),
  )
  const reentrant = REENTRANT_TUNINGS[letters.join('')]
  if (reentrant) return [...reentrant]
  const usual = usualTuning(names.length)
  const tuning = letters.map((letter, index) => {
    const pitch = parsePitchClass(letter)?.pitch
    const near = usual[index] ?? 0
    if (!pitch) return near
    const midi = midiNumber(pitch)
    return midi - 12 * Math.round((midi - near) / 12)
  })
  const rising = tuning.reduceRight<number[]>((above, midi) => {
    const [next = Infinity] = above
    return [midi < next ? midi : midi - 12, ...above]
  }, [])
  const isLikely = rising.every(
    (midi, index) => Math.abs(midi - (usual[index] ?? 0)) <= FURTHEST,
  )
  return isLikely ? rising : undefined
}

function isUsual(tuning: number[]): boolean {
  return tuning.join() === usualTuning(tuning.length).join()
}

const NAMES = String.raw`(?:[A-Ga-g][#b]?[\s,-]*)`

// The names of strings written one after another in a line, if there are any.
function namesIn(line: string): string[] {
  const [names = ''] =
    new RegExp(`(?<![A-Za-z])${NAMES}{4,8}(?![A-Za-z])`).exec(line) ?? []
  return names.match(/[A-Ga-g][#b]?/g) ?? []
}

// The names of strings with the lowest first. A small e is the high string, so
// a tuning that starts with it is written from the top.
function lowestFirst(names: string[]): string[] {
  const isFromTop = names[0] === 'e' && names.at(-1) === 'E'
  return isFromTop ? names.toReversed() : names
}

const COMMON_TUNINGS = new Set(NAMED_TUNINGS.map(([, names]) => names))

// Whether a line is the names of a guitar's strings and nothing else, close
// together, as "E A D G B E". They are as well the names of chords, so that the
// guitar has to be tuned as many are: the usual way, or that much higher or
// lower on every string, or in a way with a name.
export function isListOfStrings(line: string): boolean {
  if (!new RegExp(String.raw`^\s*${NAMES}{6}$`).test(line)) return false
  if (/\S\s{3,}\S/.test(line)) return false
  const names = lowestFirst(namesIn(line))
  const tuning = tuningNamed(names)
  return (
    tuning !== undefined &&
    (semitonesAboveStandard(tuning) !== undefined ||
      COMMON_TUNINGS.has(names.join(' ')))
  )
}

// The tuning a line gives for as many strings as it names, or for a guitar's
// six where it names none.
export function tuningGiven(line: string): number[] | undefined {
  return tuningIn(line, namesIn(line).length || 6)
}

// Whether a line names the strings and says that it does, as "Tune down half a
// step: Eb Ab Db Gb Bb Eb".
export function namesStrings(line: string): boolean {
  return (
    namesIn(line).length > 0 &&
    !isListOfStrings(line) &&
    tuningGiven(line) !== undefined
  )
}

// The tuning a line of words gives, such as "Tuning: D A D G B E", "Drop D",
// or "Tune down half a step", or a line of the strings' names alone.
export function tuningIn(line: string, strings: number): number[] | undefined {
  if (strings === 6) {
    const known = NAMED_TUNINGS.find(([pattern]) => pattern.test(line))
    if (known) return tuningNamed(known[1].split(' '))
  }
  if (/\bsteps?\b/i.test(line) && /\bdown\b/i.test(line)) {
    const isHalf = /\bhalf\b|1\/2|½/i.test(line)
    if (isHalf || /\b(whole|full)\b/i.test(line)) {
      return usualTuning(strings).map((midi) => midi - (isHalf ? 1 : 2))
    }
  }
  if (!/\btun(e|ed|ing)\b/i.test(line) && !isListOfStrings(line)) {
    return undefined
  }
  const names = new RegExp(
    `(?<![A-Za-z])${'([A-Ga-g][#b]?)[\\s,-]*'.repeat(strings)}(?![A-Za-z])`,
  ).exec(line)
  if (names) return tuningNamed(lowestFirst(names.slice(1)))
  return /\bstandard\b/i.test(line) ? usualTuning(strings) : undefined
}

// The tuning of a tab. Many tabs keep the usual names on their lines and say
// in words how the guitar is tuned, so names that differ from the usual ones
// come first, and then the words.
export function chooseTuning(
  systems: { strings: StringLine[] }[],
  inWords: number[] | undefined,
  size: number,
  reporter: Reporter,
): number[] {
  const labelled = systems
    .map(({ strings }) => strings.map(({ label }) => label).toReversed())
    .filter((labels) => labels.every(Boolean))
    .flatMap((labels) => {
      const tuning = tuningNamed(labels)
      if (!tuning) {
        reporter.dropped('Names of strings that make no known tuning', 0)
      }
      return tuning ? [tuning] : []
    })
  return (
    labelled.find((tuning) => !isUsual(tuning)) ?? inWords ?? usualTuning(size)
  )
}
