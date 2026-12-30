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
  type StaffMeasure,
} from '@gakufu/core'
import { parseChord } from './chord.ts'
import { pianoShapes } from './piano.ts'
import { chordShapes } from './strumShapes.ts'

// The notes a chord's name is played as in a part: on a guitar the first
// shape that the fingering panel shows for it, and else a chord in close
// position. A name that is no chord's, such as "N.C.", has none.
function chordOf(part: Part, name: string): Note[] {
  if (part.instrument === 'guitar') {
    const { tuning = STANDARD_GUITAR_TUNING, capo = 0 } = part
    return chordShapes.usual(name, { tuning, capo }) ?? []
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

function withChords(part: Part): Part {
  const chords = new Map<string, Note[]>()
  const chordNamed = (name: string) => {
    const chord = chords.get(name) ?? chordOf(part, name)
    chords.set(name, chord)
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
  const inMeasure = (held: StaffMeasure, measure: number): StaffMeasure => {
    const { before, names = [] } = named[measure] ?? {}
    const voices = held.voices.map((voice) => {
      const starts = eventStarts(voice)
      const events = voice.events.map((event, index) => {
        const tick = starts[index] ?? 0
        const name = names.findLast((one) => one.tick <= tick)?.name ?? before
        if (!event.slash || !name) return event
        return played(event, chordNamed(name))
      })
      return { ...voice, events }
    })
    return { ...held, voices }
  }
  const staves = part.staves.map((staff): Staff => ({
    ...staff,
    measures: staff.measures.map(inMeasure),
  }))
  return { ...part, staves }
}

// The score with the notes each slash is played as in its place, for playing
// it. A slash with no chord named for it is silent. Every event stays where it
// was.
export function withSlashChords(score: Score): Score {
  if (!hasSlashes(score)) return score
  return { ...score, parts: score.parts.map(withChords) }
}
