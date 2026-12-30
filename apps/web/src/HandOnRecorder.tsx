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
import type { Looking } from './hands.ts'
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

// The first note after an event that is another than its own.
function nextOther(
  score: Score,
  at: EventRef,
): { at: EventRef; note: Note } | undefined {
  const [now] = eventAt(score, at).notes
  let ref = nextEvent(score, at)
  while (ref) {
    const [note] = eventAt(score, ref).notes
    if (note && (!now || midiNumber(note) !== midiNumber(now))) {
      return { at: ref, note }
    }
    ref = nextEvent(score, ref)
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
  const next = nextOther(score, at)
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
