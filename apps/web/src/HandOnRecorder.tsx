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
  lowToHigh,
  recorderNote,
  soundedOnRecorder,
  type Recorder,
  type RecorderNote,
} from '@gakufu/theory'
import type { ReactNode } from 'react'
import { RecorderFingering } from './chords/RecorderFingering.tsx'
import {
  NoteProblem,
  pitchName,
  RecorderPassage,
} from './chords/RecorderWays.tsx'
import { eventAtTick } from './editor.ts'
import { isPast, timeOf, type Looking } from './hands.ts'
import { HandSection } from './HandSection.tsx'
import type { NoteGroup } from './playback.ts'

// A chord's highest note, which is most often the tune: a recorder plays one
// note at a time.
function noteOf(score: Score, at: EventRef): Note | undefined {
  return lowToHigh(eventAt(score, at).notes).at(-1)
}

// A note as the recorder's player reads it from its staff.
function readAt(
  score: Score,
  recorder: Recorder,
  at: EventRef,
  note: Note,
): RecorderNote {
  return recorderNote(
    soundedOnRecorder(note, recorder, clefOf(score, at)),
    recorder,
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
  const now = noteOf(looking.score, at)
  for (const ref of playedAfter(looking, at)) {
    const note = noteOf(looking.score, ref)
    if (note && (!now || midiNumber(note) !== midiNumber(now))) {
      return { at: ref, note }
    }
  }
  return undefined
}

// One of the two notes: its usual fingering, with the holes marked that are not
// as they were before it.
function OneNote(props: { note: RecorderNote; before?: RecorderNote }) {
  const { note, before } = props
  const [fingering] = note.fingerings
  const [last] = before?.fingerings ?? []
  if (!fingering) return null
  return (
    <>
      <RecorderFingering
        fingering={fingering}
        {...(last && { before: last })}
      />
      <div className="note-words">
        <strong>{pitchName(note.played)}</strong>
        <NoteProblem note={note} />
      </div>
    </>
  )
}

// The fingering of the note shown on a recorder beside that of the next other
// one, with the holes that change marked, or those of a passage in order.
export function HandOnRecorder(props: {
  title: string
  looking: Looking
  part: number
  staff: number
  recorder: Recorder
  // The notes shown, where they are played one after another.
  passage: NoteGroup[] | undefined
  // The other ways to play the notes than the one that is drawn, once they are
  // asked for.
  ways: ((drawn: RecorderNote | undefined) => ReactNode) | undefined
  showsWays: boolean
  onWays: () => void
  onHear: (notes: Note[]) => void
}) {
  const { looking, part, staff, recorder, passage, ways } = props
  const { score, from } = looking
  const at = eventAtTick(score, { part, staff, voice: 0, ...from })
  const now = at && noteOf(score, at)
  const present = at && now && readAt(score, recorder, at, now)
  const next = at && nextOther(looking, at)
  const following = next && readAt(score, recorder, next.at, next.note)
  return (
    <HandSection
      instrument="recorder"
      title={props.title}
      ways={ways && (() => ways(present))}
      waysName="Other fingerings"
      showsWays={props.showsWays}
      onWays={props.onWays}
      onHear={now && !passage ? () => props.onHear([now]) : undefined}
    >
      {passage && <RecorderPassage events={passage} recorder={recorder} />}
      {!passage && !present && !following && <p>No notes yet.</p>}
      {!passage && (present || following) && (
        <ul className="now-and-next">
          {present && (
            <li aria-current="true">
              <OneNote note={present} />
            </li>
          )}
          {following && (
            <li className="next">
              <OneNote note={following} {...(present && { before: present })} />
            </li>
          )}
        </ul>
      )}
    </HandSection>
  )
}
