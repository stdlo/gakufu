// What an edit of whole measures takes away besides what it was asked to:
// the marks left joined to nothing are removed, and counted by kind, so
// that whoever asked can be told in words.

import type { Event, MeasureRef, Score } from './model.ts'
import { repairVoice } from './repair.ts'
import { MAX_VOICES } from './write.ts'

// The marks an edit can take away with the rest or the voice they stood
// on, by the names they are said with.
const MARK_NAMES = [
  'tie',
  'slur',
  'hairpin',
  'pedal',
  'fermata',
  'dynamic',
  'chord symbol',
  'lyric',
] as const
export type MarkName = (typeof MARK_NAMES)[number]

// How many marks of each kind an edit removed. A kind it removed none of
// is left out.
export type MarksRemoved = Partial<Record<MarkName, number>>

export type StaffRef = { part: number; staff: number }

function marksOn(event: Event): Record<MarkName, number> {
  return {
    tie: event.notes.filter((note) => note.tieToNext).length,
    slur: event.slurStart ? 1 : 0,
    hairpin: event.hairpinStart ? 1 : 0,
    pedal: event.pedalStart ? 1 : 0,
    fermata: event.fermata ? 1 : 0,
    dynamic: event.dynamic ? 1 : 0,
    'chord symbol': event.chordSymbol ? 1 : 0,
    lyric: event.lyrics?.length ?? 0,
  }
}

function marksIn(score: Score, staves: StaffRef[]): Record<MarkName, number> {
  const total = marksOn({ duration: { base: 'whole', dots: 0 }, notes: [] })
  for (const { part, staff } of staves) {
    const measures = score.parts[part]?.staves[staff]?.measures ?? []
    const events = measures.flatMap((measure) =>
      measure.voices.flatMap((voice) => voice.events),
    )
    for (const event of events) {
      const own = marksOn(event)
      for (const name of MARK_NAMES) total[name] += own[name]
    }
  }
  return total
}

// Each staff these measures are on, once.
export function stavesOf(refs: StaffRef[]): StaffRef[] {
  const seen = new Set<string>()
  return refs
    .filter(({ part, staff }) => {
      const key = `${part}:${staff}`
      return !seen.has(key) && seen.add(key)
    })
    .map(({ part, staff }) => ({ part, staff }))
}

// An edit of some measures as it is handed back: the marks it left joined
// to nothing are removed, and every mark that went is counted.
export function settled(
  before: Score,
  edited: Score,
  touched: MeasureRef[],
): { score: Score; removed: MarksRemoved } {
  const staves = stavesOf(touched)
  let score = edited
  for (const staff of staves) {
    const measures = new Set(
      touched
        .filter((ref) => ref.part === staff.part && ref.staff === staff.staff)
        .map((ref) => ref.measure),
    )
    for (let voice = 0; voice < MAX_VOICES; voice += 1) {
      score = repairVoice(score, { ...staff, measure: 0, voice }, ({ ref }) =>
        measures.has(ref.measure),
      )
    }
  }
  const had = marksIn(before, staves)
  const has = marksIn(score, staves)
  const removed: MarksRemoved = {}
  for (const name of MARK_NAMES) {
    if (had[name] > has[name]) removed[name] = had[name] - has[name]
  }
  return { score, removed }
}
