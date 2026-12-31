// How to play a chord that is looked up by its name, or with none typed the
// notes that the score shows.

import type { Instrument, Note } from '@gakufu/core'
import type { Guitar, Recorder } from '@gakufu/theory'
import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { INSTRUMENT_NAMES } from '../instrument.ts'
import { ChordNames } from './ChordNames.tsx'
import './chords.css'
import { GuitarWays } from './GuitarWays.tsx'
import { PianoWays } from './PianoWays.tsx'
import { usePickedName } from './picked.ts'
import { recorderName, RecorderWays } from './RecorderWays.tsx'
import { readShown, titleOf, type Shown } from './shown.ts'
import { Transpose } from './Transpose.tsx'

type Props = {
  // The chord or notes of the score, or undefined when there are none. Pass the
  // same object while they are the same, and the same guitar, so shapes are
  // not worked out again.
  shown: Shown | undefined
  guitar: Guitar
  recorder: Recorder
  // The instruments to show it on, in order.
  instruments: Instrument[]
  // A guitar's notes carry their strings and frets.
  onPlay: (notes: Note[], instrument: Instrument) => void
  // With none, as while the score is only viewed, nothing can be inserted.
  onInsert?: ((notes: Note[], instrument: Instrument) => void) | undefined
}

// Space and Enter press the focused button, so the editor's own shortcuts
// on them don't also run.
function keepButtonKeys(event: KeyboardEvent) {
  const isPress = event.key === ' ' || event.key === 'Enter'
  if (isPress && event.target instanceof HTMLButtonElement) {
    event.stopPropagation()
  }
}

export function ChordLookUp(props: Props) {
  const { guitar, recorder, instruments, onPlay, onInsert } = props
  // A chord looked up stays, whatever the score shows, until it is cleared.
  const [typed, setTyped] = useState('')
  const [semitones, setSemitones] = useState(0)
  const [picked, pickName] = usePickedName(props.shown)
  const shown = useMemo(
    () => (typed.trim() ? { symbol: typed } : props.shown),
    [typed, props.shown],
  )
  const reading = useMemo(
    () => shown && readShown(shown, (names) => names[picked], semitones),
    [shown, picked, semitones],
  )
  const isShowing = reading && (reading.chord || reading.pitches.length > 0)
  const ways: Record<Instrument, ReactNode> | undefined = reading && {
    guitar: <GuitarWays {...{ reading, guitar, onPlay, onInsert }} />,
    piano: <PianoWays {...{ reading, onPlay, onInsert }} />,
    recorder: <RecorderWays {...{ reading, recorder }} />,
  }
  const headings: Record<Instrument, string> = {
    ...INSTRUMENT_NAMES,
    guitar: guitar.capo > 0 ? `Guitar, capo ${guitar.capo}` : 'Guitar',
    recorder: recorderName(recorder),
  }
  return (
    <div className="chord-look-up" onKeyDown={keepButtonKeys}>
      <div className="controls">
        <input
          type="text"
          aria-label="Name of the chord"
          placeholder="A chord, such as Am7"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          // What was looked up last gives way to what is typed.
          onFocus={(event) => event.currentTarget.select()}
        />
        <Transpose semitones={semitones} onChange={setSemitones} />
      </div>
      <h3 className="looked-up" aria-live="polite">
        {isShowing && titleOf(reading)}
      </h3>
      {reading && <ChordNames reading={reading} onPick={pickName} />}
      {reading?.heldAs && reading.chord && (
        <p>With this capo or tuning, it sounds as {reading.chord.name}.</p>
      )}
      {!shown && <p>Type the name of a chord.</p>}
      {shown && 'symbol' in shown && !isShowing && (
        <p role="status">“{shown.symbol}” is not a chord Gakufu knows.</p>
      )}
      {ways &&
        isShowing &&
        instruments.map((instrument) => (
          <section key={instrument} aria-label={INSTRUMENT_NAMES[instrument]}>
            <h4>{headings[instrument]}</h4>
            {ways[instrument]}
          </section>
        ))}
    </div>
  )
}
