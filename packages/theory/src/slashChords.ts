// What a slash plays: the chord named over it, or the last one named before
// it in its part.

import {
  eventStarts,
  hasSlashes,
  STANDARD_GUITAR_TUNING,
  type Event,
  type Note,
  type Part,
  type Score,
  type Staff,
  type Voice,
} from '@gakufu/core'
import { parseChord } from './chord.ts'
import { pianoShapes } from './piano.ts'
import { MOST_NAMES, shapesNamed } from './strumShapes.ts'

// The notes a chord's name is played as in a part: on a guitar the first
// shape that the fingering panel shows for it, and else a chord in close
// position. A name that is no chord's, such as "N.C.", has none.
function chordOf(part: Part, name: string): Note[] {
  if (part.instrument === 'guitar') {
    const { tuning = STANDARD_GUITAR_TUNING, capo = 0 } = part
    return shapesNamed(name, { tuning, capo })[0]?.notes ?? []
  }
  const chord = parseChord(name)
  return (chord && pianoShapes(chord)[0]?.pitches) ?? []
}

type Named = { tick: number; name: string }

// The chords named in a measure on any staff of the part, in order.
function namesIn(part: Part, measure: number): Named[] {
  return part.staves
    .flatMap(({ measures }) => measures[measure]?.voices ?? [])
    .flatMap((voice) => {
      const starts = eventStarts(voice)
      return voice.events.flatMap(({ chordSymbol }, index) =>
        chordSymbol ? [{ tick: starts[index] ?? 0, name: chordSymbol }] : [],
      )
    })
    .toSorted((a, b) => a.tick - b.tick)
}

function played(event: Event, chord: Note[]): Event {
  const { slash: _, slashTied, ...marked } = event
  const notes = chord.map((note) => ({
    ...note,
    ...(slashTied && { tieToNext: true }),
  }))
  return { ...marked, notes }
}

type Span = { start: number; end: number }

// The slashes of a part as the chords they are played as. Where several sound
// at one time, on two staves or in two voices, the chord is struck once: by
// the first staff's, and on one staff by the first voice's.
function withChords(part: Part): Part {
  const chords = new Map<string, Note[]>()
  const chordNamed = (name: string) => {
    const isPastMost =
      part.instrument === 'guitar' && chords.size === MOST_NAMES
    const chord = chords.get(name) ?? (isPastMost ? [] : chordOf(part, name))
    if (!isPastMost) chords.set(name, chord)
    return chord
  }
  // The last chord named before each measure.
  let last: string | undefined
  const named = (part.staves[0]?.measures ?? []).map((_, measure) => {
    const names = namesIn(part, measure)
    const before = last
    last = names.at(-1)?.name ?? last
    return { before, names }
  })
  // When the slashes that are played so far sound in each measure.
  const sounding = named.map((): Span[] => [])
  // A slash tied from the one before is played as that one is, or silent as
  // it is. `tiedIn` says which of a slash tied into the voice's first event,
  // and `tiedOn` of one tied out of its last.
  const inVoice = (voice: Voice, measure: number, tiedIn?: boolean) => {
    const { before, names = [] } = named[measure] ?? {}
    const spans = sounding[measure] ?? []
    const starts = eventStarts(voice)
    let tiedOn = tiedIn
    const events = voice.events.map((event, index) => {
      const start = starts[index] ?? 0
      const end = starts[index + 1] ?? 0
      const name = names.findLast(({ tick }) => tick <= start)?.name ?? before
      const chord = event.slash && name ? chordNamed(name) : []
      if (chord.length === 0) {
        tiedOn = undefined
        return event
      }
      const isPlayed =
        tiedOn ?? !spans.some((span) => span.start <= start && start < span.end)
      tiedOn = event.slashTied ? isPlayed : undefined
      if (!isPlayed) return event
      spans.push({ start, end })
      return played(event, chord)
    })
    return { voice: { ...voice, events }, tiedOn }
  }
  const staves = part.staves.map((staff): Staff => {
    let tiedIn: (boolean | undefined)[] = []
    const measures = staff.measures.map((held, measure) => {
      const lines = held.voices.map((voice, line) =>
        inVoice(voice, measure, tiedIn[line]),
      )
      tiedIn = lines.map(({ tiedOn }) => tiedOn)
      return { ...held, voices: lines.map(({ voice }) => voice) }
    })
    return { ...staff, measures }
  })
  return { ...part, staves }
}

// The score with the notes each slash is played as in its place, for playing
// it. A slash with no chord named for it is silent, and so is one while
// another of its part sounds. Every event stays where it was.
export function withSlashChords(score: Score): Score {
  if (!hasSlashes(score)) return score
  return { ...score, parts: score.parts.map(withChords) }
}
