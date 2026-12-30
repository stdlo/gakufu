// A guitar's hammer-ons, pull-offs, and slides: which note each leads to,
// and what becomes of them where an edit moves one of the two. Both notes
// are on one string, and each says its place there, so that neither is put
// on another string by the notes beside it.

import { produce } from 'immer'
import {
  eventAt,
  partAt,
  staffMeasureAt,
  STANDARD_GUITAR_TUNING,
  type Bend,
  type Event,
  type EventRef,
  type Legato,
  type Note,
  type Part,
  type Score,
  type SlideWay,
} from './model.ts'
import { touchingEvent } from './navigate.ts'
import { midiNumber } from './pitch.ts'
import { eventsOf, type Placed } from './repair.ts'
import {
  HIGHEST_FRET,
  neckPlaces,
  tabPositions,
  type Neck,
  type TabPosition,
} from './neck.ts'
import { MAX_VOICES } from './write.ts'

// The neck a part is played on, for a part that is a guitar's.
export function neckOf({
  instrument,
  tuning = STANDARD_GUITAR_TUNING,
  capo = 0,
}: Part): Neck | undefined {
  return instrument === 'guitar' ? { tuning, capo } : undefined
}

function placesOf(event: Event, neck: Neck): (TabPosition | undefined)[] {
  return tabPositions(event.notes, neck.tuning, neck.capo)
}

// The same as the tablature has them, with what the other voice strikes then.
function placesAt(
  score: Score,
  ref: EventRef,
  neck: Neck,
): (TabPosition | undefined)[] {
  return neckPlaces(staffMeasureAt(score, ref), ref, neck)
}

// Whether a finger can go from one fret of a string to another in this way.
// A slide needs the string pressed at both.
export function canLead(legato: Legato, from: number, to: number): boolean {
  if (legato === 'hammerOn') return to > from
  if (legato === 'pullOff') return to < from
  return from > 0 && to > 0 && from !== to
}

// A note of an event that leads to one of the next event: which each of the
// two is in its event, and where they are on the neck.
export type LegatoPair = {
  legato: Legato
  from: number
  to: number
  string: number
  frets: { from: number; to: number }
}

// The notes of an event that lead to one of the event after it: each to
// the note on its string.
export function legatoPairs(
  event: Event,
  next: Event,
  neck: Neck,
): LegatoPair[] {
  if (!event.notes.some(({ legato }) => legato)) return []
  const places = placesOf(event, neck)
  const nextPlaces = placesOf(next, neck)
  return event.notes.flatMap(({ legato }, from) => {
    const place = places[from]
    if (!legato || !place) return []
    const to = nextPlaces.findIndex((other) => other?.string === place.string)
    const reached = nextPlaces[to]
    if (!reached || !canLead(legato, place.fret, reached.fret)) return []
    const frets = { from: place.fret, to: reached.fret }
    return [{ legato, from, to, string: place.string, frets }]
  })
}

// Where a note is on a string, when the string can play it.
function fretOn(note: Note, string: number, neck: Neck): number | undefined {
  if (note.string === string && note.fret !== undefined) return note.fret
  const open = neck.tuning.at(-string)
  if (open === undefined) return undefined
  const fret = midiNumber(note) - open - neck.capo
  return fret >= 0 && fret + neck.capo <= HIGHEST_FRET ? fret : undefined
}

// Whether a string is free for a note of an event: no other note says that
// it is there, and the note itself says no other string.
function isFreeFor(note: Note, string: number, { notes }: Event): boolean {
  if (note.string !== undefined) return note.string === string
  return notes.every((other) => other === note || other.string !== string)
}

// The strings of a neck with these first, each once.
function stringsFrom(
  first: (number | undefined)[],
  { tuning }: Neck,
): number[] {
  const all = tuning.map((_, index) => index + 1)
  return [...new Set([...first.filter((one) => one !== undefined), ...all])]
}

export type LegatoTarget = {
  next: EventRef
  // Which of the next event's notes it is.
  note: number
  string: number
  frets: { from: number; to: number }
}

// The note after one that a hammer-on, a pull-off, or a slide from it would
// lead to, and the string both are on. In a chord it is the note on the same
// string. One note alone leads to another alone on any string that can play
// both and that neither says it is not on, the one they are on first.
export function legatoTarget(
  score: Score,
  ref: EventRef,
  note: number,
  legato: Legato,
): LegatoTarget | undefined {
  const neck = neckOf(partAt(score, ref.part))
  const next = touchingEvent(score, ref)
  const event = eventAt(score, ref)
  const from = event.notes[note]
  if (!neck || !next || !from) return undefined
  const after = eventAt(score, next)
  const here = placesAt(score, ref, neck)[note]?.string
  const there = placesAt(score, next, neck)
  const areAlone = event.notes.length === 1 && after.notes.length === 1
  const index = areAlone
    ? 0
    : there.findIndex((place) => place && place.string === here)
  const to = after.notes[index]
  if (!to) return undefined
  const strings = stringsFrom([here, there[index]?.string], neck)
  for (const string of strings) {
    if (!isFreeFor(from, string, event)) continue
    if (!isFreeFor(to, string, after)) continue
    const start = fretOn(from, string, neck)
    const end = fretOn(to, string, neck)
    if (start === undefined || end === undefined) continue
    if (canLead(legato, start, end)) {
      return { next, note: index, string, frets: { from: start, to: end } }
    }
  }
  return undefined
}

// Leads a note of an event to the one after it, in place of how it led
// there, or with none leaves the two apart. Both notes are given their
// place on the string they share.
export function setLegato(
  score: Score,
  ref: EventRef,
  note: number,
  legato: Legato | undefined,
): Score {
  const target = legato && legatoTarget(score, ref, note, legato)
  if (legato && !target) {
    throw new RangeError(`A ${legato} leads to the next note of its string`)
  }
  return produce(score, (draft) => {
    const from = eventAt(draft, ref).notes[note]
    if (!from) return
    if (!target) {
      delete from.legato
      return
    }
    from.legato = legato
    delete from.slideOut
    from.string = target.string
    from.fret = target.frets.from
    const to = eventAt(draft, target.next).notes[target.note]
    if (!to) return
    to.string = target.string
    to.fret = target.frets.to
  })
}

// The fret a note of a guitar's part is pressed at, 0 for an open string.
export function fretAt(
  score: Score,
  ref: EventRef,
  note: number,
): number | undefined {
  const neck = neckOf(partAt(score, ref.part))
  return neck && placesAt(score, ref, neck)[note]?.fret
}

// Bends the string of a note of an event, in place of a bend it has, or with
// none leaves it as it is pressed.
export function setBend(
  score: Score,
  ref: EventRef,
  note: number,
  bend: Bend | undefined,
): Score {
  return produce(score, (draft) => {
    const bent = eventAt(draft, ref).notes[note]
    if (!bent) return
    if (bend) bent.bend = bend
    else delete bent.bend
  })
}

// Slides into a note of an event from no fret in particular, or with no way
// not.
export function setSlideIn(
  score: Score,
  ref: EventRef,
  note: number,
  way: SlideWay | undefined,
): Score {
  return produce(score, (draft) => {
    const slid = eventAt(draft, ref).notes[note]
    if (!slid) return
    if (way) slid.slideIn = way
    else delete slid.slideIn
  })
}

// Slides off a note to no fret in particular, in place of how it led to the
// next, or with no way not.
export function setSlideOut(
  score: Score,
  ref: EventRef,
  note: number,
  way: SlideWay | undefined,
): Score {
  return produce(score, (draft) => {
    const slid = eventAt(draft, ref).notes[note]
    if (!slid) return
    if (way) {
      slid.slideOut = way
      delete slid.legato
    } else {
      delete slid.slideOut
    }
  })
}

// A score, and the hammer-ons, pull-offs, and slides that were taken off it
// for having no note to lead to.
export type LegatosSettled = {
  score: Score
  lost: { ref: EventRef; legato: Legato }[]
}

// The score with each hammer-on, pull-off, and slide that was read from a
// file or a tab leading to a note, both on one string, and those that lead to
// none taken off. A finger going up a string is hammered on and one going
// down pulled off, whichever of the two was written.
export function placeLegatos(score: Score): LegatosSettled {
  const lost: LegatosSettled['lost'] = []
  let placed = score
  score.parts.forEach((part, index) => {
    if (!neckOf(part)) return
    for (const { ref, event } of eventsOfPart(score, index)) {
      event.notes.forEach(({ legato }, note) => {
        if (!legato) return
        const ways: Legato[] =
          legato === 'slide' ? ['slide'] : ['hammerOn', 'pullOff']
        const way = ways.find((one) => legatoTarget(placed, ref, note, one))
        if (!way) lost.push({ ref, legato })
        placed = setLegato(placed, ref, note, way)
      })
    }
  })
  return { score: placed, lost }
}

type NoteRef = { ref: EventRef; note: number }

// Every event of a part, a voice of a staff at a time.
function eventsOfPart(score: Score, part: number): Placed[] {
  const staves = score.parts[part]?.staves ?? []
  return staves.flatMap((_, staff) =>
    Array.from({ length: MAX_VOICES }, (_, voice) =>
      eventsOf(score, { part, staff, measure: 0, voice }),
    ).flat(),
  )
}

// The runs of notes of a guitar's part that lead from each to the next, all
// of a run on one string.
function legatoRuns(score: Score, part: number, neck: Neck): NoteRef[][] {
  const staves = score.parts[part]?.staves ?? []
  return staves.flatMap((_, staff) =>
    Array.from({ length: MAX_VOICES }, (_, voice) => {
      const events = eventsOf(score, { part, staff, measure: 0, voice })
      const runs: NoteRef[][] = []
      // The runs that go on to the event at hand, by the note they reach.
      let open = new Map<number, NoteRef[]>()
      events.forEach(({ ref, event }, index) => {
        const next = events[index + 1]
        const goesOn = new Map<number, NoteRef[]>()
        const isTouching =
          next && event.notes.some(({ legato }) => legato)
            ? touchingEvent(score, ref) !== undefined
            : false
        const pairs =
          next && isTouching ? legatoPairs(event, next.event, neck) : []
        for (const { from, to } of pairs) {
          const run = open.get(from) ?? [{ ref, note: from }]
          if (run.length === 1) runs.push(run)
          if (next) run.push({ ref: next.ref, note: to })
          goesOn.set(to, run)
        }
        open = goesOn
      })
      return runs
    }).flat(),
  )
}

// The string a whole run can be on, now that its notes are other pitches:
// the one it was on, or else the one that takes it lowest on the neck.
function stringFor(
  score: Score,
  run: NoteRef[],
  was: number | undefined,
  neck: Neck,
): number | undefined {
  const places = stringsFrom([was], neck).flatMap((string) => {
    const frets = run.map(({ ref, note }) => {
      const event = eventAt(score, ref)
      const own = event.notes[note]
      return own && isFreeFor(own, string, event)
        ? fretOn(own, string, neck)
        : undefined
    })
    const known = frets.filter((fret) => fret !== undefined)
    return known.length === run.length
      ? [{ string, highest: Math.max(...known) }]
      : []
  })
  const same = places.find(({ string }) => string === was)
  return (same ?? places.toSorted((a, b) => a.highest - b.highest)[0])?.string
}

// A score whose notes were given other pitches, and so lost their places on
// the neck, with the notes that led from one to the next on one string
// again: the string they were on, or else another that can play them all.
// Those that no string can play are left as they are.
export function keepLegatos(before: Score, after: Score): Score {
  return before.parts.reduce((kept, part, index) => {
    const neck = neckOf(part)
    if (!neck) return kept
    return legatoRuns(before, index, neck).reduce((placed, run) => {
      // A note that was moved past another of its chord is at another place in
      // it.
      const isWhole = run.every(({ ref, note }) => {
        const [was, is] = [before, placed].map(
          (score) => eventAt(score, ref).notes,
        )
        return (
          was?.length === is?.length &&
          was?.[note]?.legato === is?.[note]?.legato
        )
      })
      const hasMoved = run.some(
        ({ ref }) => eventAt(before, ref) !== eventAt(placed, ref),
      )
      const [first] = run
      if (!isWhole || !hasMoved || !first) return placed
      const was = placesOf(eventAt(before, first.ref), neck)[first.note]
      const string = stringFor(placed, run, was?.string, neck)
      if (string === undefined) return placed
      return produce(placed, (draft) => {
        for (const { ref, note } of run) {
          const own = eventAt(draft, ref).notes[note]
          if (!own) continue
          own.string = string
          own.fret = fretOn(own, string, neck)
        }
      })
    }, kept)
  }, after)
}

// A note that leads on, and the note it leads to with its place on the neck,
// where there is one on its string.
type Lead = NoteRef & { legato: Legato; to?: NoteRef & TabPosition }

function leadsOf(score: Score, part: number, neck: Neck): Lead[] {
  return eventsOfPart(score, part).flatMap(({ ref, event }) => {
    if (!event.notes.some(({ legato }) => legato)) return []
    const next = touchingEvent(score, ref)
    const pairs = next ? legatoPairs(event, eventAt(score, next), neck) : []
    return event.notes.flatMap(({ legato }, note): Lead[] => {
      if (!legato) return []
      const pair = pairs.find(({ from }) => from === note)
      if (!pair || !next) return [{ ref, note, legato }]
      const { string, frets } = pair
      const to = { ref: next, note: pair.to, string, fret: frets.to }
      return [{ ref, note, legato, to }]
    })
  })
}

// The score without the hammer-ons, pull-offs, and slides that lead to no
// note, as after an edit that took the next note away or put it on another
// string, and which went. A note written in place of the one led to says its
// place as that one did, so that nothing struck with it moves it to another
// string. Any edit can do that, so it is done once, to the score an edit or
// an import leaves.
export function settleLegatos(score: Score): LegatosSettled {
  const leads = score.parts.flatMap((part, index) => {
    const neck = neckOf(part)
    return neck ? leadsOf(score, index, neck) : []
  })
  const loose = leads.filter(({ to }) => !to)
  const unplaced = leads
    .flatMap(({ to }) => to ?? [])
    .filter(
      ({ ref, note }) => eventAt(score, ref).notes[note]?.fret === undefined,
    )
  if (loose.length === 0 && unplaced.length === 0) return { score, lost: [] }
  const settled = produce(score, (draft) => {
    for (const { ref, note } of loose) {
      delete eventAt(draft, ref).notes[note]?.legato
    }
    for (const { ref, note, string, fret } of unplaced) {
      Object.assign(eventAt(draft, ref).notes[note] ?? {}, { string, fret })
    }
  })
  return {
    score: settled,
    lost: loose.map(({ ref, legato }) => ({ ref, legato })),
  }
}

// A stretch of a run of events, by the index of the event it starts on and
// of the one it ends on. It starts on -1 where it comes from before the run,
// and ends on the run's length where it goes on after it.
type Stretch = { from: number; to: number }

function slursOver(events: Event[]): Stretch[] {
  const slurs: Stretch[] = []
  let from: number | undefined = -1
  events.forEach(({ slurStart, slurEnd }, index) => {
    if (slurEnd && from !== undefined) slurs.push({ from, to: index })
    if (slurEnd) from = undefined
    if (slurStart) from = index
  })
  if (from !== undefined && from >= 0) slurs.push({ from, to: events.length })
  return slurs
}

// The slurs that a run of events of one voice has for its hammer-ons,
// pull-offs, and slides: one over each group of notes that lead from one to
// the next. Where a written slur is over a whole group, it is the group's
// too. `leadsIn` says that the event before the run leads into it.
export function legatoSlurs(events: Event[], leadsIn = false): Stretch[] {
  const written = slursOver(events)
  const groups: Stretch[] = []
  let from = leadsIn ? -1 : undefined
  events.forEach((event, index) => {
    const leadsOn = event.notes.some(({ legato }) => legato)
    if (leadsOn) from ??= index
    else if (from !== undefined) {
      groups.push({ from, to: index })
      from = undefined
    }
  })
  if (from !== undefined) groups.push({ from, to: events.length })
  return groups.filter(
    (group) =>
      !written.some((slur) => slur.from <= group.from && slur.to >= group.to),
  )
}
