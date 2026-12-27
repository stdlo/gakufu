import {
  eventAt,
  measureMetaAt,
  pitchFromMidi,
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
import { insertNotes } from './entry.ts'
import { Fretboard } from './Fretboard.tsx'
import { audition, soundingNotes } from './playback.ts'
import { update, useEditor } from './store.ts'

const SOPRANO_BAROQUE: Recorder = { size: 'soprano', system: 'baroque' }
const FOLLOW_MS = 150

function sameNotes(a: Note[] | undefined, b: Note[] | undefined): boolean {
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
  const [sounding, setSounding] = useState<Note[]>()

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = soundingNotes()
      setSounding((before) => (sameNotes(before, now) ? before : now))
    }, FOLLOW_MS)
    return () => window.clearInterval(timer)
  }, [])

  const events = useMemo(
    () => selected({ score, selection }).map((ref) => eventAt(score, ref)),
    [score, selection],
  )
  const notes = useMemo(
    () => sounding ?? events.flatMap((event) => event.notes),
    [sounding, events],
  )
  const shown = useMemo((): Shown | undefined => {
    const symbol = sounding ? undefined : events[0]?.chordSymbol
    if (symbol) return { symbol }
    return notes.length > 0 ? { pitches: notes } : undefined
  }, [sounding, events, notes])

  const guitarPart = score.parts.find((part) => part.instrument === 'guitar')
  const guitar = useMemo(
    (): Guitar => ({
      tuning: guitarPart?.tuning ?? STANDARD_GUITAR_TUNING,
      capo: guitarPart?.capo ?? 0,
    }),
    [guitarPart],
  )
  const recorder =
    score.parts.find((part) => part.recorder)?.recorder ?? SOPRANO_BAROQUE
  const positions = useMemo(
    () =>
      tabPositions(notes, guitar.tuning, guitar.capo).filter(
        (position) => position !== undefined,
      ),
    [notes, guitar],
  )

  return (
    <aside className="side" aria-label="Fingering and chords">
      {guitarPart && (
        <section className="neck">
          <h2>On the neck</h2>
          <Fretboard
            tuning={guitar.tuning}
            capo={guitar.capo}
            positions={positions}
            onPick={
              editing
                ? (place) =>
                    update((editor) =>
                      insertNotes(
                        editor,
                        [noteAt(editor, guitar, place)],
                        'guitar',
                      ),
                    )
                : undefined
            }
          />
          <p className="detail">
            {editing
              ? 'The selected notes. Click a string at a fret to write that note.'
              : 'The selected notes, or the ones sounding as the score plays.'}
          </p>
        </section>
      )}
      <ChordPanel
        shown={shown}
        guitar={guitar}
        recorder={recorder}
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
