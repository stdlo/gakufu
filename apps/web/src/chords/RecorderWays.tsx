import { midiNumber, type Pitch } from '@gakufu/core'
import {
  lowToHigh,
  pitchClassName,
  recorderArpeggio,
  recorderNote,
  soundedOnRecorder,
  type Fingering,
  type Recorder,
  type RecorderNote,
} from '@gakufu/theory'
import { NO_OTHER_WAY } from './Playable.tsx'
import { RecorderFingering } from './RecorderFingering.tsx'
import type { Reading, ShownEvent } from './shown.ts'

export function pitchName(pitch: Pitch): string {
  return pitchClassName(pitch) + pitch.octave
}

const SIZES = { soprano: 'Soprano', alto: 'Alto' }

// Its fingering is said where it is not the usual one.
export function recorderName({ size, system }: Recorder): string {
  return `${SIZES[size]} recorder${system === 'german' ? ', German' : ''}`
}

// What is wrong with a note for the recorder, which is then shown in another
// octave.
export function NoteProblem({ note }: { note: RecorderNote }) {
  const { asked, problem } = note
  if (!problem) return null
  return (
    <small className="problem">
      {pitchName(asked)} is {problem}
    </small>
  )
}

function NoteFingering(props: {
  note: RecorderNote
  fingering: Fingering
  // One of the note's other ways, after the usual one.
  isOther?: boolean
}) {
  const { note, fingering, isOther = false } = props
  return (
    <li>
      <RecorderFingering fingering={fingering} />
      <strong>{pitchName(note.played)}</strong>
      {isOther && <small>another way</small>}
      {fingering.bellClosed && <small>end closed</small>}
      <NoteProblem note={note} />
    </li>
  )
}

// The notes as the recorder's player reads each from its staff, in the
// score's order. A note that comes from no staff is taken as it sounds.
function readFromStaves(events: ShownEvent[], recorder: Recorder): Pitch[] {
  return events.flatMap(({ notes, clef }) =>
    lowToHigh<Pitch>(
      clef
        ? notes.map((note) => soundedOnRecorder(note, recorder, clef))
        : notes,
    ),
  )
}

// Each sound once, low to high.
function distinct(pitches: Pitch[]): Pitch[] {
  const bySound = new Map(pitches.map((pitch) => [midiNumber(pitch), pitch]))
  return lowToHigh([...bySound.values()])
}

// The notes of a passage in their own order, as its player reads them.
export function RecorderPassage(props: {
  events: ShownEvent[]
  recorder: Recorder
}) {
  const { events, recorder } = props
  const notes = readFromStaves(events, recorder).map((pitch) =>
    recorderNote(pitch, recorder),
  )
  return (
    <ul className="ways fingerings">
      {notes.map((note, index) =>
        note.fingerings
          .slice(0, 1)
          .map((fingering) => (
            <NoteFingering key={index} note={note} fingering={fingering} />
          )),
      )}
    </ul>
  )
}

type Props = {
  reading: Reading
  recorder: Recorder
  // The note whose usual fingering is drawn over these already: that is left
  // out.
  drawn?: RecorderNote | undefined
}

// A recorder plays one note at a time, so a chord is its notes in turn, low to
// high. A chord looked up by name is set in the recorder's range. One note has
// each of the ways to finger it.
export function RecorderWays(props: Props) {
  const { reading, recorder, drawn } = props
  const { chord, events, isPassage } = reading
  if (isPassage) return <RecorderPassage events={events} recorder={recorder} />
  const read = readFromStaves(events, recorder)
  const played =
    read.length === 0 && chord
      ? recorderArpeggio(chord, recorder)
      : distinct(read)
  const notes = played.map((pitch) => recorderNote(pitch, recorder))
  const isDrawn = ({ asked }: RecorderNote) =>
    drawn !== undefined && midiNumber(asked) === midiNumber(drawn.asked)
  const [only, ...others] = notes
  if (!only || others.length > 0) {
    return (
      <ul className="ways fingerings">
        {notes
          .filter((note) => !isDrawn(note))
          .map((note) =>
            note.fingerings
              .slice(0, 1)
              .map((fingering) => (
                <NoteFingering
                  key={pitchName(note.asked)}
                  note={note}
                  fingering={fingering}
                />
              )),
          )}
      </ul>
    )
  }
  const left = isDrawn(only) ? 1 : 0
  if (only.fingerings.length <= left) return <p>{NO_OTHER_WAY}</p>
  return (
    <ul className="ways fingerings">
      {only.fingerings.slice(left).map((fingering, index) => (
        <NoteFingering
          key={index}
          note={only}
          fingering={fingering}
          isOther={index + left > 0}
        />
      ))}
    </ul>
  )
}
