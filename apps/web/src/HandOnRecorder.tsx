import {
  clefOf,
  eventAt,
  midiNumber,
  nextEvent,
  type EventRef,
  type Note,
  type Score,
} from '@gakufu/core'
import {
  pitchClassName,
  recorderNote,
  soundedOnRecorder,
  type Fingering,
  type Recorder,
} from '@gakufu/theory'
import { RecorderFingering } from './chords/RecorderFingering.tsx'
import { eventAtTick } from './editor.ts'
import { isPast, timeOf, type Looking } from './hands.ts'
import { HandSection } from './HandSection.tsx'

type Shown = { name: string; fingering: Fingering }

// The usual fingering of a note, as its player reads it from its staff.
function fingered(
  score: Score,
  recorder: Recorder,
  at: EventRef,
  note: Note,
): Shown | undefined {
  const read = soundedOnRecorder(note, recorder, clefOf(score, at))
  const { played, fingerings } = recorderNote(read, recorder)
  const [fingering] = fingerings
  return (
    fingering && { name: pitchClassName(played) + played.octave, fingering }
  )
}

// The events that are played after one: up to the end of a passage that is
// played round and round, and then all of the passage once more.
function* playedAfter(
  { score, round }: Looking,
  at: EventRef,
): Generator<EventRef> {
  const goesOn = (ref: EventRef | undefined): ref is EventRef =>
    ref !== undefined && !(round && isPast(round, timeOf(score, ref)))
  let ref = nextEvent(score, at)
  for (; goesOn(ref); ref = nextEvent(score, ref)) yield ref
  if (!round) return
  const start = { ...at, measure: round.first, tick: round.from }
  ref = eventAtTick(score, start)
  for (; goesOn(ref); ref = nextEvent(score, ref)) yield ref
}

// The first note played after an event that is another than its own.
function nextOther(
  looking: Looking,
  at: EventRef,
): { at: EventRef; note: Note } | undefined {
  const [now] = eventAt(looking.score, at).notes
  for (const ref of playedAfter(looking, at)) {
    const [note] = eventAt(looking.score, ref).notes
    if (note && (!now || midiNumber(note) !== midiNumber(now))) {
      return { at: ref, note }
    }
  }
  return undefined
}

// The fingering of the note shown on a recorder beside that of the next other
// one, with the holes that change marked.
export function HandOnRecorder(props: { looking: Looking; part: number }) {
  const { looking, part } = props
  const { score, from } = looking
  const recorder = score.parts[part]?.recorder
  if (!recorder) return null
  const at = eventAtTick(score, { part, staff: 0, voice: 0, ...from })
  if (!at) return null
  const [now] = eventAt(score, at).notes
  const next = nextOther(looking, at)
  if (!now) return null
  const present = fingered(score, recorder, at, now)
  const following = next && fingered(score, recorder, next.at, next.note)
  if (!present) return null
  return (
    <HandSection title="Now and next">
      <ul className="now-and-next">
        <li aria-current="true">
          <RecorderFingering fingering={present.fingering} />
          <strong>{present.name}</strong>
        </li>
        {following && (
          <li className="next">
            <RecorderFingering
              fingering={following.fingering}
              before={present.fingering}
            />
            <span>{following.name}</span>
          </li>
        )}
      </ul>
    </HandSection>
  )
}
