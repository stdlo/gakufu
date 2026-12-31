import type { Note } from '@gakufu/core'
import {
  closePosition,
  fromRoot,
  nameChords,
  pianoShapes,
} from '@gakufu/theory'
import { useMemo } from 'react'
import { ChordNames } from './chords/ChordNames.tsx'
import { usePickedRoot } from './chords/picked.ts'
import { GuitarWays } from './chords/GuitarWays.tsx'
import { PianoWays } from './chords/PianoWays.tsx'
import { recorderName, RecorderWays } from './chords/RecorderWays.tsx'
import { readShown, titleOf } from './chords/shown.ts'
import { replaceChord } from './chordShapes.ts'
import { eventAtTick } from './editor.ts'
import { HandOnKeys } from './HandOnKeys.tsx'
import { HandOnNeck } from './HandOnNeck.tsx'
import { HandOnRecorder } from './HandOnRecorder.tsx'
import type { Looking } from './hands.ts'
import { groupAt, shownOf, type NotesShown } from './notesShown.ts'
import { recorderOf, useGuitarOf, type ShownOn } from './shownOn.ts'
import { update, useEditor } from './store.ts'
import { hear, putIn } from './trying.ts'

type Props = ShownOn & {
  // The notes shown, of every staff.
  notes: NotesShown
  // Where they are, a moment later.
  looking: Looking
  // Whether the other ways to play them are shown.
  showsWays: boolean
  onWays: () => void
}

// The notes shown that are on a staff. One that the cursor is not on has those
// it plays where the cursor is.
function useNotesOn({ part, staff, notes, looking }: Props): NotesShown {
  const score = useEditor((editor) => editor.score)
  return useMemo(() => {
    const isHere = notes.groups.some(({ at }) => at.part === part)
    const { from } = looking
    if (isHere || notes.isSounding || from.measure >= score.measures.length) {
      const groups = notes.groups.filter(
        ({ at }) => at.part === part && at.staff === staff,
      )
      return { ...notes, groups }
    }
    const at = eventAtTick(score, { part, staff, voice: 0, ...from })
    return { ...notes, groups: at ? [groupAt(score, at)] : [] }
  }, [score, notes, looking, part, staff])
}

// How the notes shown on one staff are played on one instrument.
export function Hand(props: Props) {
  const { instrument, part, staff, isOwn, looking } = props
  const { showsWays, onWays } = props
  const score = useEditor((editor) => editor.score)
  const editing = useEditor((editor) => editor.mode.name !== 'view')
  const written = score.parts[part]
  const notes = useNotesOn(props)
  const guitar = useGuitarOf(written)
  const recorder = recorderOf(written)
  const shown = useMemo(
    () => shownOf(score, notes, guitar),
    [score, notes, guitar],
  )
  const [picked, pickRoot] = usePickedRoot(shown)
  const reading = useMemo(
    () =>
      shown &&
      readShown(
        shown,
        (names) => names.find((chord) => fromRoot(chord).name === picked),
        0,
      ),
    [shown, picked],
  )

  const onHear = (played: Note[]) => hear(played, instrument, written)
  const { groups, isSounding } = notes
  const isPassage = !isSounding && groups.length > 1
  const [only] = isPassage || isSounding ? [] : groups
  // The chord selected on this staff, whose place another way to play it takes.
  const chordAt = isOwn && only && only.notes.length > 1 ? only.at : undefined
  const trying = {
    onPlay: onHear,
    onInsert: !editing
      ? undefined
      : chordAt
        ? (played: Note[]) =>
            update((editor) => replaceChord(editor, chordAt, played))
        : putIn,
    isInPlace: chordAt !== undefined,
  }
  const name = reading && titleOf(reading)
  const names = reading && (
    <ChordNames
      reading={reading}
      onPick={(index) => {
        const chord = reading.names[index]
        if (chord) pickRoot(chord)
      }}
    />
  )

  if (instrument === 'guitar') {
    return (
      <HandOnNeck
        {...{ looking, part, staff, guitar, groups, onHear }}
        {...{ showsWays, onWays }}
        canPick={isOwn && editing}
        name={name}
        says={
          reading?.heldAs &&
          reading.chord &&
          `With this capo or tuning, it sounds as ${reading.chord.name}.`
        }
        ways={
          reading &&
          ((onNeck) => (
            <>
              {names}
              <GuitarWays {...{ reading, guitar, onNeck, ...trying }} />
            </>
          ))
        }
      />
    )
  }
  if (instrument === 'piano') {
    const played = groups.flatMap((group) => group.notes)
    // A chord symbol over a melody's note or a rest asks for its chord. Notes
    // that are a chord already are the hand's own way to play it.
    const isOfSymbol =
      shown && 'symbol' in shown && nameChords(played).length === 0
    const shape =
      isOfSymbol && reading?.chord ? pianoShapes(reading.chord)[0] : undefined
    const onKeys = shape?.pitches ?? played
    // A chord that this staff has is turned as it lies. The notes of a passage,
    // or of another instrument, are brought together for a hand first.
    const isChordHere = isOwn && !isPassage
    const written = isChordHere ? played : closePosition(played)
    return (
      <HandOnKeys
        {...{ name, looking, part, staff, isOwn, isPassage, onHear }}
        {...{ showsWays, onWays }}
        notes={onKeys}
        shape={shape}
        ways={
          reading &&
          (() => (
            <>
              {names}
              <PianoWays
                {...{ reading, onKeys, ...trying }}
                written={isOfSymbol ? undefined : written}
              />
            </>
          ))
        }
      />
    )
  }
  return (
    <HandOnRecorder
      {...{ looking, part, staff, recorder, onHear }}
      {...{ showsWays, onWays }}
      title={isOwn ? recorderName(recorder) : 'Recorder'}
      passage={isPassage ? groups : undefined}
      ways={
        reading && !isPassage
          ? (drawn) => <RecorderWays {...{ reading, recorder, drawn }} />
          : undefined
      }
    />
  )
}
