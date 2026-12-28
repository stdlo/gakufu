// Hairpins and the sustain pedal, put over notes and removed. Each runs from
// the start of one event of a voice to the end of another.

import { produce, type Draft } from 'immer'
import {
  eventAt,
  partAt,
  voiceAt,
  type Event,
  type EventRef,
  type Hairpin,
  type Score,
  type VoiceRef,
} from './model.ts'
import { eventsBetween, nextEvent, previousEvent } from './navigate.ts'
import { eventsOf, type Placed } from './repair.ts'
import { eventStarts } from './ticks.ts'

// A kind of mark: how its start is read and written, and the field of its
// end.
type Run<Kind> = {
  end: 'hairpinEnd' | 'pedalEnd'
  read: (event: Event) => Kind | undefined
  write: (event: Draft<Event>, kind: Kind | undefined) => void
}

const HAIRPIN: Run<Hairpin> = {
  end: 'hairpinEnd',
  read: (event) => event.hairpinStart,
  write: (event, hairpin) => {
    if (hairpin) event.hairpinStart = hairpin
    else delete event.hairpinStart
  },
}

const PEDAL: Run<true> = {
  end: 'pedalEnd',
  read: (event) => event.pedalStart || undefined,
  write: (event, down) => {
    if (down) event.pedalStart = true
    else delete event.pedalStart
  },
}

// Events that follow one another in a voice, by the first and the last.
export type Stretch = { from: EventRef; to: EventRef }

// The run that is still going once an event has gone by, if one is.
function runPast<Kind>(
  score: Score,
  ref: EventRef | undefined,
  run: Run<Kind>,
): Kind | undefined {
  for (let at = ref; at; at = previousEvent(score, at)) {
    const event = eventAt(score, at)
    if (event[run.end]) return undefined
    const kind = run.read(event)
    if (kind !== undefined) return kind
  }
  return undefined
}

// The nearest event of a voice after or before this one that is printed,
// since time that is not printed carries no mark.
function printedBeside(
  score: Score,
  ref: EventRef,
  step: typeof nextEvent,
): EventRef | undefined {
  let at = step(score, ref)
  while (at && eventAt(score, at).hidden) at = step(score, at)
  return at
}

// Takes every run of a kind off events that follow one another in a voice.
// One that starts before them ends before them, and what is left of one that
// goes on past them starts again there.
function cleared<Kind>(score: Score, over: EventRef[], run: Run<Kind>): Score {
  const [first] = over
  const last = over.at(-1)
  if (!first || !last) return score
  const before = printedBeside(score, first, previousEvent)
  const after = printedBeside(score, last, nextEvent)
  const cutShort = runPast(score, before, run)
  const goesOn = runPast(score, last, run)
  return produce(score, (draft) => {
    for (const ref of over) {
      const event = eventAt(draft, ref)
      run.write(event, undefined)
      delete event[run.end]
    }
    if (before && cutShort !== undefined) eventAt(draft, before)[run.end] = true
    if (after && goesOn !== undefined) run.write(eventAt(draft, after), goesOn)
  })
}

// Whether one run lies over exactly these events.
function isOver<Kind>(
  score: Score,
  over: EventRef[],
  run: Run<Kind>,
  kind: Kind,
): boolean {
  return over.every((ref, index) => {
    const event = eventAt(score, ref)
    const starts = index === 0 ? kind : undefined
    const ends = index === over.length - 1
    return run.read(event) === starts && Boolean(event[run.end]) === ends
  })
}

// The events of the run of a kind that an event lies under, if one does.
function runOver<Kind>(
  score: Score,
  ref: EventRef,
  run: Run<Kind>,
  kind: Kind,
): EventRef[] {
  let from: EventRef | undefined = ref
  while (from && run.read(eventAt(score, from)) === undefined) {
    from = previousEvent(score, from)
    if (from && eventAt(score, from)[run.end]) return []
  }
  if (!from || run.read(eventAt(score, from)) !== kind) return []
  let to: EventRef | undefined = ref
  while (to && !eventAt(score, to)[run.end]) to = nextEvent(score, to)
  return to ? eventsBetween(score, from, to) : []
}

// When events that follow one another start and end, to tell whether those of
// two voices take the same time.
function timeOf(score: Score, over: EventRef[]): string {
  const [first] = over
  const last = over.at(-1)
  if (!first || !last) return ''
  const start = eventStarts(voiceAt(score, first))[first.event]
  const end = eventStarts(voiceAt(score, last))[last.event + 1]
  return [first.measure, start, last.measure, end].join()
}

// Puts a run over a stretch of a voice, or removes it. `others` are the
// stretches of other voices at the same time that share the mark: it is one
// for all of them, so it is there when any of them has it, and any other of
// its kind there gives way. A single event under a run of the kind loses it,
// as one under a slur does.
function toggleRun<Kind>(
  score: Score,
  stretch: Stretch,
  others: Stretch[],
  run: Run<Kind>,
  kind: Kind,
): Score {
  const all = [stretch, ...others].map(({ from, to }) =>
    eventsBetween(score, from, to),
  )
  const [own = []] = all
  const [first] = own
  const last = own.at(-1)
  if (!first || !last) return score
  const isThere = (over: EventRef[]) =>
    timeOf(score, over) === timeOf(score, own) && isOver(score, over, run, kind)
  const there =
    own.length === 1
      ? all.flatMap(([ref]) => (ref ? [runOver(score, ref, run, kind)] : []))
      : all.filter(isThere)
  if (there.some((over) => over.length > 0)) {
    return there.reduce((left, over) => cleared(left, over, run), score)
  }
  const free = all.reduce((left, over) => cleared(left, over, run), score)
  return produce(free, (draft) => {
    run.write(eventAt(draft, first), kind)
    eventAt(draft, last)[run.end] = true
  })
}

// Draws a crescendo or a diminuendo hairpin along the events from one to
// another of a voice, or removes the one of that kind that is there. With
// `others`, stretches of other voices at the same time, it is one hairpin
// for all of them.
export function toggleHairpin(
  score: Score,
  from: EventRef,
  to: EventRef,
  hairpin: Hairpin,
  others: Stretch[] = [],
): Score {
  return toggleRun(score, { from, to }, others, HAIRPIN, hairpin)
}

function isEarlier(
  a: { measure: number; tick: number },
  b: { measure: number; tick: number },
): boolean {
  return a.measure === b.measure ? a.tick < b.tick : a.measure < b.measure
}

const startOf = ({ ref, start }: Placed) => ({
  measure: ref.measure,
  tick: start,
})
const endOf = ({ ref, end }: Placed) => ({ measure: ref.measure, tick: end })

// The stretches of a part's other voices that sound in the time of one.
function alongside(score: Score, { from, to }: Stretch): Stretch[] {
  const own = eventsOf(score, from)
  const isAt = (ref: EventRef) => (placed: Placed) =>
    placed.ref.measure === ref.measure && placed.ref.event === ref.event
  const first = own.find(isAt(from))
  const last = own.find(isAt(to))
  if (!first || !last) return []
  const voices = partAt(score, from.part).staves.flatMap(
    ({ measures }, staff): VoiceRef[] => {
      const most = Math.max(...measures.map((measure) => measure.voices.length))
      return Array.from({ length: most }, (_, voice) => ({
        ...from,
        staff,
        voice,
      }))
    },
  )
  return voices
    .filter(({ staff, voice }) => staff !== from.staff || voice !== from.voice)
    .flatMap((voice) => {
      const during = eventsOf(score, voice).filter(
        (placed) =>
          isEarlier(startOf(first), endOf(placed)) &&
          isEarlier(startOf(placed), endOf(last)),
      )
      const [begins] = during
      const ends = during.at(-1)
      return begins && ends ? [{ from: begins.ref, to: ends.ref }] : []
    })
}

// Puts the sustain pedal down at one event of a piano's voice and lifts it
// after another, or removes the pedal that is there. A piano has one pedal,
// so one that another voice of the part has at that time gives way too. One
// that starts on the event after another ends is a lift and retake, and so
// is one put where a pedal is already down.
export function togglePedal(score: Score, from: EventRef, to: EventRef): Score {
  const { instrument } = partAt(score, from.part)
  if (instrument !== 'piano') {
    throw new RangeError(`A ${instrument} has no sustain pedal`)
  }
  const others = alongside(score, { from, to })
  return toggleRun(score, { from, to }, others, PEDAL, true)
}

// The score with every hairpin and pedal that starts or ends inside some
// measures cut to what is outside them, before those measures are deleted.
export function cutAtMeasures(
  score: Score,
  from: number,
  count: number,
): Score {
  const voices = score.parts.flatMap(({ staves }, part) =>
    staves.flatMap(({ measures }, staff) => {
      const refs = measures
        .slice(from, from + count)
        .flatMap(({ voices }, offset) =>
          voices.flatMap(({ events }, voice) =>
            events.map((_, event): EventRef => ({
              part,
              staff,
              measure: from + offset,
              voice,
              event,
            })),
          ),
        )
      return [...Map.groupBy(refs, ({ voice }) => voice).values()]
    }),
  )
  const cut = <Kind>(before: Score, over: EventRef[], run: Run<Kind>) => {
    const isCut = over.some((ref) => {
      const event = eventAt(before, ref)
      return run.read(event) !== undefined || event[run.end]
    })
    return isCut ? cleared(before, over, run) : before
  }
  return voices.reduce(
    (left, over) => cut(cut(left, over, HAIRPIN), over, PEDAL),
    score,
  )
}
