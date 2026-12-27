import {
  eventAt,
  STANDARD_GUITAR_TUNING,
  type Instrument,
  type Note,
  type Pitch,
} from '@gakufu/core'
import type { Guitar, Recorder } from '@gakufu/theory'
import { useEffect, useMemo, useState } from 'react'
import { ChordPanel } from './chords/ChordPanel.tsx'
import type { Shown } from './chords/shown.ts'
import { selected } from './editor.ts'
import { insertNotes } from './entry.ts'
import { audition, soundingNotes } from './playback.ts'
import { update, useEditor } from './store.ts'

const SOPRANO_BAROQUE: Recorder = { size: 'soprano', system: 'baroque' }
const FOLLOW_MS = 150

function samePitches(a: Pitch[] | undefined, b: Pitch[] | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

// The chord panel beside the score, showing what the score has at the
// selection: the chord symbol written there, or else the selected notes.
// While the score plays it follows the notes that are sounding.
export function ChordDock() {
  const score = useEditor((editor) => editor.score)
  const selection = useEditor((editor) => editor.selection)
  const [sounding, setSounding] = useState<Pitch[]>()

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = soundingNotes()
      setSounding((before) => (samePitches(before, now) ? before : now))
    }, FOLLOW_MS)
    return () => window.clearInterval(timer)
  }, [])

  const shown = useMemo((): Shown | undefined => {
    if (sounding) return { pitches: sounding }
    if (!selection) return undefined
    const events = selected({ score, selection }).map((ref) =>
      eventAt(score, ref),
    )
    const symbol = events[0]?.chordSymbol
    if (symbol) return { symbol }
    const pitches = events.flatMap((event) => event.notes)
    return pitches.length > 0 ? { pitches } : undefined
  }, [score, selection, sounding])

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

  return (
    <ChordPanel
      shown={shown}
      guitar={guitar}
      recorder={recorder}
      onPlay={audition}
      onInsert={(notes: Note[], instrument: Instrument) =>
        update((editor) => insertNotes(editor, notes, instrument))
      }
    />
  )
}
