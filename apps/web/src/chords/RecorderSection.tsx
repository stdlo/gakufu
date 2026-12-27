import type { Clef, Pitch } from '@gakufu/core'
import {
  pitchClassName,
  recorderArpeggio,
  recorderNote,
  soundedOnRecorder,
  type Recorder,
  type RecorderNote,
} from '@gakufu/theory'
import { RecorderFingering } from './RecorderFingering.tsx'
import type { Reading } from './shown.ts'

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

type Props = { reading: Reading; recorder: Recorder; clef: Clef | undefined }

// A recorder plays one note at a time, so a chord is its notes in turn,
// low to high.
export function RecorderSection({ reading, recorder, clef }: Props) {
  const { chord, run } = reading
  // A passage is fingered note by note in its own order.
  const pitches = run.length > 0 ? run.flat() : reading.pitches
  // Notes from a staff are fingered as a recorder player reads them
  // there; a chord looked up by name is set in the recorder's range.
  const read = clef
    ? pitches.map((pitch) => soundedOnRecorder(pitch, recorder, clef))
    : pitches
  const played =
    pitches.length > 0 || !chord ? read : recorderArpeggio(chord, recorder)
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
