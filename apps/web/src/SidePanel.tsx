import {
  eventAt,
  measureMetaAt,
  pitchFromMidi,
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
  const editing = useEditor((editor) => editor.mode !== 'view')
  const [sounding, setSounding] = useState<NoteGroup[]>()

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = soundingEvents()
      setSounding((before) => (sameGroups(before, now) ? before : now))
    }, FOLLOW_MS)
    return () => window.clearInterval(timer)
  }, [])

  // What is shown: each event sounding, or else each selected event,
  // with the part it belongs to.
  const groups = useMemo(
    (): NoteGroup[] =>
      sounding ??
      selected({ score, selection }).map((ref) => ({
        part: ref.part,
        clef: staffMeasureAt(score, ref).clef,
        notes: eventAt(score, ref).notes,
      })),
    [score, selection, sounding],
  )
  const shown = useMemo((): Shown | undefined => {
    const head = sounding ? undefined : selection?.head
    const symbol = head && eventAt(score, head).chordSymbol
    if (symbol) return { symbol }
    const pitches = groups.flatMap((group) => group.notes)
    if (pitches.length === 0) return undefined
    // Notes sounding together are a chord; ones selected one after
    // another are a passage.
    const events = groups.map((group) => group.notes)
    const played = events.filter((notes) => notes.length > 0)
    return !sounding && played.length > 1
      ? { pitches, run: played }
      : { pitches }
  }, [score, selection, sounding, groups])

  const guitarIndex = score.parts.findIndex(
    (part) => part.instrument === 'guitar',
  )
  const guitarPart = score.parts[guitarIndex]
  const guitar = useMemo(
    (): Guitar => ({
      tuning: guitarPart?.tuning ?? STANDARD_GUITAR_TUNING,
      capo: guitarPart?.capo ?? 0,
    }),
    [guitarPart],
  )
  // The recorder fingered is the one the shown notes are written for, or
  // else the score's first. The notes are read from their staff as its
  // player would read that page, another instrument's too.
  const first = groups[0]
  const recorder =
    (first && score.parts[first.part]?.recorder) ??
    score.parts.find((part) => part.recorder)?.recorder ??
    SOPRANO_BAROQUE
  const clef = first?.clef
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
    <aside className="side" aria-label="Fingering and chords">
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
              ? 'The selected guitar notes. Click a string at a fret to put that note there.'
              : 'The selected guitar notes, or the ones sounding as the score plays.'}
          </p>
        </section>
      )}
      <ChordPanel
        shown={shown}
        guitar={guitar}
        recorder={recorder}
        clef={clef}
        onPlay={audition}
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
