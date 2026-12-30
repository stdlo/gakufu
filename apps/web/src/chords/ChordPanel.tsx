// How to play a chord, or a note, on each of three instruments.

import type { Instrument, Note } from '@gakufu/core'
import { pitchClassName, type Guitar, type Recorder } from '@gakufu/theory'
import {
  Fragment,
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { INSTRUMENT_NAMES } from '../instrument.ts'
import './chords.css'
import { GuitarSection } from './GuitarSection.tsx'
import { PianoSection } from './PianoSection.tsx'
import { RecorderSection } from './RecorderSection.tsx'
import { readShown, type Reading, type Shown } from './shown.ts'
import { Transpose } from './Transpose.tsx'

export type ChordPanelProps = {
  // The chord or notes to show, or undefined when there are none. Pass the
  // same object while they are the same, and the same guitar, so shapes are
  // not worked out again.
  shown: Shown | undefined
  guitar: Guitar
  // The hand on the guitar's neck, where the score is for another instrument.
  neck?: ReactNode
  recorder: Recorder
  // The instrument the notes are written for, which comes first.
  instrument: Instrument
  // A guitar's notes carry their strings and frets.
  onPlay: (notes: Note[], instrument: Instrument) => void
  // With none, as while the score is only viewed, nothing can be inserted.
  onInsert?: (notes: Note[], instrument: Instrument) => void
}

const INSTRUMENTS: Instrument[] = ['guitar', 'piano', 'recorder']

function titleOf(reading: Reading): string {
  const { chord, heldAs, pitches, events, isPassage } = reading
  if (chord) return heldAs ?? chord.name
  const [note, ...others] = pitches
  if (note && others.length === 0) return pitchClassName(note) + note.octave
  // A passage is named in the order it is played.
  const named = isPassage ? events.flatMap((event) => event.notes) : pitches
  return named.map(pitchClassName).join(' ')
}

// Which of the names that fit was picked. It belongs to the notes it was
// picked for, and gives way when the score shows others.
type Pick = { over: string; name: number }

// Space and Enter press the focused button, so the editor's own shortcuts
// on them don't also run.
function keepButtonKeys(event: KeyboardEvent) {
  const isPress = event.key === ' ' || event.key === 'Enter'
  if (isPress && event.target instanceof HTMLButtonElement) {
    event.stopPropagation()
  }
}

export function ChordPanel(props: ChordPanelProps) {
  const { guitar, recorder, onPlay, onInsert } = props
  const ordered = [
    props.instrument,
    ...INSTRUMENTS.filter((instrument) => instrument !== props.instrument),
  ]
  const over = JSON.stringify(props.shown ?? null)
  const [pick, setPick] = useState<Pick>({ over, name: 0 })
  // A chord looked up stays, whatever the score shows, until it is cleared.
  const [typed, setTyped] = useState('')
  const [semitones, setSemitones] = useState(0)
  const [hidden, setHidden] = useState<Instrument[]>([])

  const picked = pick.over === over ? pick.name : 0
  const shown = useMemo(
    () => (typed.trim() ? { symbol: typed } : props.shown),
    [typed, props.shown],
  )
  const reading = useMemo(
    () => shown && readShown(shown, picked, semitones),
    [shown, picked, semitones],
  )
  // The neck has what the score has, and not a chord that is looked up or
  // notes that are transposed.
  const neck = typed.trim() || semitones !== 0 ? undefined : props.neck
  const sections: Record<Instrument, ReactNode> | undefined = reading && {
    guitar: <GuitarSection {...{ reading, guitar, neck, onPlay, onInsert }} />,
    piano: <PianoSection {...{ reading, onPlay, onInsert }} />,
    recorder: <RecorderSection reading={reading} recorder={recorder} />,
  }
  const isShowing = reading && (reading.chord || reading.pitches.length > 0)
  const toggle = (instrument: Instrument) =>
    setHidden(
      hidden.includes(instrument)
        ? hidden.filter((other) => other !== instrument)
        : [...hidden, instrument],
    )

  return (
    <div className="chord-panel" onKeyDown={keepButtonKeys}>
      <div className="names">
        <h2 aria-live="polite">{reading && isShowing && titleOf(reading)}</h2>
        {reading && reading.names.length > 1 && (
          <div role="group" aria-label="Names that fit">
            {reading.names.map((name, i) => (
              <button
                key={name.name}
                aria-pressed={name.name === reading.chord?.name}
                onClick={() => setPick({ over, name: i })}
              >
                {name.name}
              </button>
            ))}
          </div>
        )}
      </div>
      {reading?.heldAs && reading.chord && (
        <p>With this capo or tuning, it sounds as {reading.chord.name}.</p>
      )}
      {!shown && <p>Select a note or a chord, or look one up.</p>}
      {shown && 'symbol' in shown && !isShowing && (
        <p role="status">“{shown.symbol}” is not a chord Gakufu knows.</p>
      )}
      {sections && isShowing && (
        <div className="instruments">
          {ordered
            .filter((instrument) => !hidden.includes(instrument))
            .map((instrument) => (
              <Fragment key={instrument}>{sections[instrument]}</Fragment>
            ))}
        </div>
      )}
      <details
        onToggle={({ currentTarget: fold }) =>
          fold.scrollIntoView({ block: 'nearest' })
        }
      >
        <summary>Look up or transpose</summary>
        <div className="controls">
          <input
            type="search"
            aria-label="Look up a chord"
            placeholder="Look up a chord, such as Am7"
            autoComplete="off"
            spellCheck={false}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            // Escape gives the keyboard back to the score, and leaves what is
            // looked up, which the browser would clear.
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return
              event.preventDefault()
              event.currentTarget.blur()
            }}
          />
          <Transpose semitones={semitones} onChange={setSemitones} />
          <div role="group" aria-label="Instruments shown">
            {ordered.map((instrument) => (
              <button
                key={instrument}
                aria-pressed={!hidden.includes(instrument)}
                onClick={() => toggle(instrument)}
              >
                {INSTRUMENT_NAMES[instrument]}
              </button>
            ))}
          </div>
        </div>
      </details>
    </div>
  )
}
