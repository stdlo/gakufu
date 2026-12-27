import { midiNumber, type Pitch } from '@gakufu/core'
import {
  lowToHigh,
  pitchClassName,
  recorderArpeggio,
  recorderNote,
  soundedOnRecorder,
  type Recorder,
  type RecorderNote,
} from '@gakufu/theory'
import { RecorderFingering } from './RecorderFingering.tsx'
import type { Reading, ShownEvent } from './shown.ts'

function pitchName(pitch: Pitch): string {
  return pitchClassName(pitch) + pitch.octave
}

const SIZES = { soprano: 'Soprano', alto: 'Alto' }
const SYSTEMS = { baroque: 'baroque', german: 'German' }

type NoteProps = {
  note: RecorderNote
  // Whether to show the other ways to finger it too.
  withAlternatives: boolean
}

function NoteFingerings({ note, withAlternatives }: NoteProps) {
  const { asked, played, problem } = note
  const fingerings = withAlternatives
    ? note.fingerings
    : note.fingerings.slice(0, 1)
  return fingerings.map((fingering, i) => (
    <li key={i}>
      <RecorderFingering fingering={fingering} />
      <strong>{pitchName(played)}</strong>
      {i > 0 && <small>another way</small>}
      {fingering.bellClosed && <small>end closed</small>}
      {problem && (
        <small className="problem">
          {pitchName(asked)} is {problem}
        </small>
      )}
    </li>
  ))
}

type Props = { reading: Reading; recorder: Recorder }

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

// A recorder plays one note at a time, so a chord is its notes in turn,
// low to high, and a passage is its notes in their own order. A chord
// looked up by name is set in the recorder's range.
export function RecorderSection({ reading, recorder }: Props) {
  const { chord, events, isPassage } = reading
  const read = readFromStaves(events, recorder)
  const played =
    read.length === 0 && chord
      ? recorderArpeggio(chord, recorder)
      : isPassage
        ? read
        : distinct(read)
  const notes = played.map((pitch) => recorderNote(pitch, recorder))
  return (
    <section aria-label="Recorder">
      <h3>
        {SIZES[recorder.size]} recorder, {SYSTEMS[recorder.system]}
      </h3>
      <ul className="fingerings">
        {notes.map((note, i) => (
          <NoteFingerings
            key={i}
            note={note}
            withAlternatives={notes.length === 1}
          />
        ))}
      </ul>
    </section>
  )
}
