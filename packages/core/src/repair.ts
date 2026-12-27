// Ties and slurs join two events, so an edit to one end can leave the
// other end's mark joined to nothing. After an edit, those loose marks
// are removed: a tie from the note just before the edit that no longer
// has its pitch after it, and a slur's start or end left without its
// partner.

import { produce } from 'immer'
import {
  eventAt,
  type Event,
  type EventRef,
  type Score,
  type VoiceRef,
} from './model.ts'
import { midiNumber } from './pitch.ts'
import { eventStarts } from './ticks.ts'

type Loose =
  | { ref: EventRef; mark: 'slurStart' | 'slurEnd' }
  | { ref: EventRef; mark: 'tie'; note: number }

type Placed = { ref: EventRef; event: Event; end: number }

function eventsOf(score: Score, voice: VoiceRef): Placed[] {
  const measures = score.parts[voice.part]?.staves[voice.staff]?.measures ?? []
  return measures.flatMap((measure, measureIndex) => {
    const inVoice = measure.voices[voice.voice]
    if (!inVoice) return []
    const starts = eventStarts(inVoice)
    return inVoice.events.map((event, index) => ({
      ref: { ...voice, measure: measureIndex, event: index },
      event,
      end: starts[index + 1] ?? 0,
    }))
  })
}

function looseSlurs(events: Placed[]): Loose[] {
  const loose: Loose[] = []
  let open: EventRef | undefined
  for (const { ref, event } of events) {
    if (event.slurEnd) {
      if (!open) loose.push({ ref, mark: 'slurEnd' })
      open = undefined
    }
    if (event.slurStart) {
      if (open) loose.push({ ref: open, mark: 'slurStart' })
      open = ref
    }
  }
  if (open) loose.push({ ref: open, mark: 'slurStart' })
  return loose
}

// The ties of the last event that ends at or before the edit, when the
// event now after it doesn't have their pitch.
function looseTies(
  events: Placed[],
  edit: VoiceRef & { tick: number },
): Loose[] {
  const before = events.findLastIndex(
    ({ ref, end }) =>
      ref.measure < edit.measure ||
      (ref.measure === edit.measure && end <= edit.tick),
  )
  const source = events[before]
  const after = events[before + 1]?.event.notes.map(midiNumber) ?? []
  if (!source) return []
  return source.event.notes.flatMap((note, index): Loose[] =>
    note.tieToNext && !after.includes(midiNumber(note))
      ? [{ ref: source.ref, mark: 'tie', note: index }]
      : [],
  )
}

// The score without the marks an edit at a place in a voice left joined
// to nothing. A score with none is returned as it is.
export function repairVoice(
  score: Score,
  edit: VoiceRef & { tick: number },
): Score {
  const events = eventsOf(score, edit)
  const loose = [...looseSlurs(events), ...looseTies(events, edit)]
  if (loose.length === 0) return score
  return produce(score, (draft) => {
    for (const found of loose) {
      const event = eventAt(draft, found.ref)
      if (found.mark === 'tie') delete event.notes[found.note]?.tieToNext
      else delete event[found.mark]
    }
  })
}
