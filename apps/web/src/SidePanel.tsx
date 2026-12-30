import {
  clefOf,
  eventAt,
  measureMetaAt,
  midiNumber,
  neckPlaces,
  pitchFromMidi,
  soundOf,
  STANDARD_GUITAR_TUNING,
  placesTogether,
  staffMeasureAt,
  struckWith,
  type Instrument,
  type Note,
  type TabPosition,
} from '@gakufu/core'
import type { Guitar, Recorder } from '@gakufu/theory'
import { useDeferredValue, useMemo } from 'react'
import { ChordPanel } from './chords/ChordPanel.tsx'
import type { Shown, ShownEvent } from './chords/shown.ts'
import { partAtSelection, selected, type Editor } from './editor.ts'
import { insertNotes, pickOnNeck } from './entry.ts'
import { HandOnKeys } from './HandOnKeys.tsx'
import { HandOnNeck } from './HandOnNeck.tsx'
import { HandOnRecorder } from './HandOnRecorder.tsx'
import { HandSection } from './HandSection.tsx'
import { timeOf, type Looking } from './hands.ts'
import { audition, usePlaying, type NoteGroup } from './playback.ts'
import { useLastHeard, useSounding } from './sounding.ts'
import { update, useEditor } from './store.ts'

const SOPRANO_BAROQUE: Recorder = { size: 'soprano', system: 'baroque' }

// Where each note of a group is on the neck: where the tablature has it beside
// the others struck with it, sounding or not.
function placesOf(
  { at, notes, among }: NoteGroup,
  guitar: Guitar,
): (TabPosition | undefined)[] {
  const places = placesTogether(among, guitar)[at.voice] ?? []
  return notes.map((note) => places[among[at.voice]?.indexOf(note) ?? -1])
}

// A passage's events without the notes that only hold a tie on from the
// event before, which are not played again. The others keep their places.
function withoutTiedOn(groups: NoteGroup[], guitar: Guitar): ShownEvent[] {
  return groups.map((group, index) => {
    const places = placesOf(group, guitar)
    const before = groups[index - 1]?.notes ?? []
    const held = new Set(
      before.filter((note) => note.tieToNext).map((note) => midiNumber(note)),
    )
    return {
      clef: group.clef,
      measure: group.at.measure,
      notes: group.notes
        .map((note, at) => ({ ...note, ...places[at] }))
        .filter((note) => !held.has(midiNumber(note))),
    }
  })
}

// The note a string sounds at a fret, written in the key where the
// selection is, with its place on the neck.
function noteAt(editor: Editor, guitar: Guitar, place: TabPosition): Note {
  const open = guitar.tuning[guitar.tuning.length - place.string] ?? 0
  const measure = editor.selection?.head.measure ?? editor.cursor.measure
  const key = measureMetaAt(editor.score, measure).key
  return {
    ...pitchFromMidi(open + guitar.capo + place.fret, key),
    string: place.string,
    fret: place.fret,
  }
}

// The panel beside the score that shows how to play what is selected:
// the hand there and where it goes next, on a guitar's neck, a piano's keys,
// or a recorder, and then the chord or note on each of the three.
// While the score plays it follows the notes that are sounding.
export function SidePanel() {
  const score = useEditor((editor) => editor.score)
  const selection = useEditor((editor) => editor.selection)
  const mode = useEditor((editor) => editor.mode)
  const editing = useEditor((editor) => editor.mode.name !== 'view')
  const cursor = useEditor((editor) => editor.cursor)
  const sounding = useSounding()
  // The part and the staff the cursor is on, whatever else sounds.
  const watchedIndex = useEditor(partAtSelection)
  const watched = score.parts[watchedIndex]
  const staff = selection?.head.staff ?? cursor.staff

  // What is shown: each event sounding, or else each selected event.
  const groups = useMemo(
    (): NoteGroup[] =>
      sounding ??
      selected({ score, selection, mode }).map((ref) => {
        const { notes } = eventAt(score, ref)
        return {
          at: ref,
          time: timeOf(score, ref),
          clef: clefOf(score, ref),
          notes,
          among: struckWith(staffMeasureAt(score, ref), ref),
        }
      }),
    [score, selection, mode, sounding],
  )
  // The guitar and the recorder fingered are the ones the shown notes
  // are written for, or else the score's first of each.
  const shownPart = score.parts[groups[0]?.at.part ?? 0]
  const guitarPart =
    shownPart?.instrument === 'guitar'
      ? shownPart
      : score.parts.find((part) => part.instrument === 'guitar')
  const guitarIndex = guitarPart ? score.parts.indexOf(guitarPart) : -1
  const guitar = useMemo(
    (): Guitar => ({
      tuning: guitarPart?.tuning ?? STANDARD_GUITAR_TUNING,
      capo: guitarPart?.capo ?? 0,
    }),
    [guitarPart],
  )
  const shown = useMemo((): Shown | undefined => {
    // A chord symbol is shown for the one event it stands on.
    const only = !sounding && groups.length === 1 ? selection?.head : undefined
    if (only) {
      const { chordSymbol: symbol, notes } = eventAt(score, only)
      const isGuitars = only.part === guitarIndex
      if (symbol) return isGuitars ? { symbol, notes, guitar } : { symbol }
    }
    // Notes sounding together are a chord; ones selected one after
    // another are a passage.
    const events = (sounding ? groups : withoutTiedOn(groups, guitar)).filter(
      (group) => group.notes.length > 0,
    )
    if (events.length === 0) return undefined
    return { events, isPassage: !sounding && events.length > 1 }
  }, [score, selection, sounding, groups, guitar, guitarIndex])

  const recorder =
    shownPart?.recorder ??
    score.parts.find((part) => part.recorder)?.recorder ??
    SOPRANO_BAROQUE
  // The neck is for the guitar's part, or in a score with none for the
  // piano's staff that the cursor is on, as a guitar would play it.
  const isPiano = watched?.instrument === 'piano'
  const neckPart = guitarPart ? guitarIndex : watchedIndex
  const neckStaff = guitarPart ? 0 : staff
  // The notes shown that are on its neck.
  const positions = useMemo(
    () =>
      groups
        .filter(({ at }) => at.part === neckPart && at.staff === neckStaff)
        .flatMap((group) => placesOf(group, guitar))
        .filter((position) => position !== undefined),
    [groups, neckPart, neckStaff, guitar],
  )

  // The shapes of the hand are worked out and drawn a moment after everything
  // else, so that they hold back neither a key nor the notes shown.
  const heard = useLastHeard(sounding)
  const passage = useEditor((editor) => editor.passage)
  const round = usePlaying() ? passage : undefined
  const now = useMemo((): Looking => {
    // A measure can be deleted while it sounds.
    if (heard && heard.measure < score.measures.length) {
      return { score, from: heard, to: heard, round }
    }
    const [from = cursor, ...others] = sounding
      ? []
      : groups.map(({ time }) => time)
    return { score, from, to: others.at(-1) ?? from, round }
  }, [score, groups, sounding, heard, cursor, round])
  const looking = useDeferredValue(now)

  function pick(place: TabPosition) {
    update((editor) => {
      const head = editor.selection?.head
      const notes = head ? eventAt(editor.score, head).notes : []
      const places = head
        ? neckPlaces(staffMeasureAt(editor.score, head), head, guitar)
        : []
      return pickOnNeck(
        editor,
        noteAt(editor, guitar, place),
        (note) => places[notes.indexOf(note)]?.string === place.string,
      )
    })
  }

  const neck = (
    <HandOnNeck
      looking={looking}
      part={neckPart}
      staff={neckStaff}
      guitar={guitar}
      positions={positions}
      onPick={guitarPart && editing ? pick : undefined}
    />
  )
  return (
    <aside className="side" aria-label="Fingering" data-help="hands">
      {guitarPart && <HandSection title="On the neck">{neck}</HandSection>}
      {isPiano && (
        <HandOnKeys
          looking={looking}
          part={watchedIndex}
          staff={staff}
          notes={groups
            .filter(({ at }) => at.part === watchedIndex && at.staff === staff)
            .flatMap(({ notes }) => notes)}
        />
      )}
      {watched?.instrument === 'recorder' && (
        <HandOnRecorder looking={looking} part={watchedIndex} />
      )}
      <ChordPanel
        shown={shown}
        neck={!guitarPart && isPiano ? neck : undefined}
        guitar={guitar}
        recorder={recorder}
        instrument={shownPart?.instrument ?? 'piano'}
        onPlay={(notes, instrument) =>
          // A chord shown for another instrument is heard as that one.
          audition(notes, {
            instrument,
            sound:
              shownPart?.instrument === instrument
                ? soundOf(shownPart)
                : instrument,
          })
        }
        onInsert={
          editing
            ? (inserted: Note[], instrument: Instrument) =>
                update((editor) => insertNotes(editor, inserted, instrument))
            : undefined
        }
      />
    </aside>
  )
}
