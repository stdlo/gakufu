import {
  eventAt,
  measureMetaAt,
  midiNumber,
  pitchFromMidi,
  soundOf,
  staffMeasureAt,
  STANDARD_GUITAR_TUNING,
  tabPositions,
  type Instrument,
  type Note,
  type TabPosition,
} from '@gakufu/core'
import type { Guitar, Recorder } from '@gakufu/theory'
import { useEffect, useMemo, useState } from 'react'
import { ChordPanel } from './chords/ChordPanel.tsx'
import type { Shown } from './chords/shown.ts'
import { selected, type Editor } from './editor.ts'
import { insertNotes, pickOnNeck } from './entry.ts'
import { Fretboard } from './Fretboard.tsx'
import { audition, soundingEvents, type NoteGroup } from './playback.ts'
import { update, useEditor } from './store.ts'

const SOPRANO_BAROQUE: Recorder = { size: 'soprano', system: 'baroque' }
const FOLLOW_MS = 150

// A passage's events without the notes that only hold a tie on from the
// event before, which are not played again.
function withoutTiedOn(groups: NoteGroup[]): NoteGroup[] {
  return groups.map((group, index) => {
    const before = groups[index - 1]?.notes ?? []
    const held = new Set(
      before.filter((note) => note.tieToNext).map((note) => midiNumber(note)),
    )
    return {
      ...group,
      notes: group.notes.filter((note) => !held.has(midiNumber(note))),
    }
  })
}

function sameGroups(
  a: NoteGroup[] | undefined,
  b: NoteGroup[] | undefined,
): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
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
// on a guitar score the neck with each note's string and fret, then the
// chord or note as guitar shapes, piano keys, and recorder fingerings.
// While the score plays it follows the notes that are sounding.
export function SidePanel() {
  const score = useEditor((editor) => editor.score)
  const selection = useEditor((editor) => editor.selection)
  const mode = useEditor((editor) => editor.mode)
  const editing = useEditor((editor) => editor.mode.name !== 'view')
  const [sounding, setSounding] = useState<NoteGroup[]>()

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = soundingEvents()
      setSounding((before) => (sameGroups(before, now) ? before : now))
    }, FOLLOW_MS)
    return () => window.clearInterval(timer)
  }, [])

  // What is shown: each event sounding, or else each selected event,
  // with the part and the staff it belongs to.
  const groups = useMemo(
    (): NoteGroup[] =>
      sounding ??
      selected({ score, selection, mode }).map((ref) => ({
        part: ref.part,
        clef: staffMeasureAt(score, ref).clef,
        measure: ref.measure,
        notes: eventAt(score, ref).notes,
      })),
    [score, selection, mode, sounding],
  )
  // The guitar and the recorder fingered are the ones the shown notes
  // are written for, or else the score's first of each.
  const shownPart = score.parts[groups[0]?.part ?? 0]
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
    const events = (sounding ? groups : withoutTiedOn(groups)).filter(
      (group) => group.notes.length > 0,
    )
    if (events.length === 0) return undefined
    return { events, isPassage: !sounding && events.length > 1 }
  }, [score, selection, sounding, groups, guitar, guitarIndex])

  const recorder =
    shownPart?.recorder ??
    score.parts.find((part) => part.recorder)?.recorder ??
    SOPRANO_BAROQUE
  // The guitar's own notes on its neck, each event fingered by itself as
  // the tablature under the staff has it.
  const positions = useMemo(
    () =>
      groups
        .filter((group) => group.part === guitarIndex)
        .flatMap((group) =>
          tabPositions(group.notes, guitar.tuning, guitar.capo),
        )
        .filter((position) => position !== undefined),
    [groups, guitarIndex, guitar],
  )

  function pick(place: TabPosition) {
    update((editor) => {
      const head = editor.selection?.head
      const notes = head ? eventAt(editor.score, head).notes : []
      const places = tabPositions(notes, guitar.tuning, guitar.capo)
      return pickOnNeck(
        editor,
        noteAt(editor, guitar, place),
        (note) => places[notes.indexOf(note)]?.string === place.string,
      )
    })
  }

  return (
    <aside className="side" aria-label="Fingering">
      {guitarPart && (
        <section className="neck">
          <h2>On the neck</h2>
          <Fretboard
            tuning={guitar.tuning}
            capo={guitar.capo}
            positions={positions}
            onPick={editing ? pick : undefined}
          />
          <p className="detail">
            {editing
              ? 'The selected guitar notes. Press a string at a fret to put that note there.'
              : 'The selected guitar notes, or the ones sounding as the score plays.'}
          </p>
        </section>
      )}
      <ChordPanel
        shown={shown}
        guitar={guitar}
        recorder={recorder}
        instrument={shownPart?.instrument ?? 'piano'}
        onPlay={(notes, instrument) =>
          // A chord shown for another instrument is heard as that one.
          audition(
            notes,
            shownPart?.instrument === instrument
              ? soundOf(shownPart)
              : instrument,
          )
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
