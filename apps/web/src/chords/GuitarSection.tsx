import type { Instrument, Note } from '@gakufu/core'
import {
  guitarPlaces,
  guitarVoicings,
  pitchClassName,
  voicingAt,
  type Chord,
  type Guitar,
  type Voicing,
} from '@gakufu/theory'
import { useMemo, type ReactNode } from 'react'
import { fretsText, GuitarDiagram } from './GuitarDiagram.tsx'
import { Playable } from './Playable.tsx'
import type { Reading } from './shown.ts'
import { TabStrip } from './TabStrip.tsx'

type Props = {
  reading: Reading
  guitar: Guitar
  neck: ReactNode
  onPlay: (notes: Note[], instrument: Instrument) => void
  onInsert?: (notes: Note[], instrument: Instrument) => void
}

// The chord's shapes, with the one the score has first.
function chordVoicings(
  chord: Chord,
  frets: Reading['frets'],
  guitar: Guitar,
): Voicing[] {
  const voicings = guitarVoicings(chord, guitar)
  const written = frets && voicingAt(frets, chord, guitar)
  if (!written) return voicings
  const isWritten = (voicing: Voicing) =>
    fretsText(voicing) === fretsText(written)
  return [
    voicings.find(isWritten) ?? written,
    ...voicings.filter((voicing) => !isWritten(voicing)),
  ]
}

function voicingsOf(
  { chord, frets, pitches }: Reading,
  guitar: Guitar,
): Voicing[] {
  if (chord) return chordVoicings(chord, frets, guitar)
  const [note, ...others] = pitches
  return note && others.length === 0 ? guitarPlaces(note, guitar) : []
}

function emptyText({ chord, pitches }: Reading): string {
  if (chord) return `No shape for ${chord.name} fits a hand in this tuning.`
  return pitches.length === 1
    ? 'This note is off the end of the neck.'
    : 'No chord name fits these notes.'
}

// "finger 1 on strings 6 2 1", for each finger a voicing uses, and which
// notes of the chord it goes without.
function detailsOf({ fingers, omits }: Voicing): string {
  const held = [1, 2, 3, 4].flatMap((finger) => {
    const strings = fingers.flatMap((other, i) =>
      other === finger ? [fingers.length - i] : [],
    )
    if (strings.length === 0) return []
    const noun = strings.length > 1 ? 'strings' : 'string'
    return [`finger ${finger} on ${noun} ${strings.join(' ')}`]
  })
  const missing = omits.length > 0 ? [omitsText(omits)] : []
  return [...held, ...missing].join(', ')
}

function omitsText(omits: Voicing['omits']): string {
  return `without ${omits.map(pitchClassName).join(', ')}`
}

export function GuitarSection(props: Props) {
  const { reading, guitar, neck, onPlay, onInsert } = props
  // Working out the shapes for a tuning that isn't standard can take
  // 20 ms, too long to repeat each time the panel is drawn.
  const voicings = useMemo(() => voicingsOf(reading, guitar), [reading, guitar])
  return (
    <section aria-label="Guitar">
      <h3>Guitar{guitar.capo > 0 && `, capo ${guitar.capo}`}</h3>
      {neck}
      {reading.isPassage && (
        <TabStrip events={reading.events} guitar={guitar} />
      )}
      {voicings.length === 0 && !reading.isPassage && (
        <p>{emptyText(reading)}</p>
      )}
      <ul>
        {voicings.map((voicing) => {
          const frets = fretsText(voicing)
          const name = `${reading.heldAs ?? reading.chord?.name ?? 'the note'}, frets ${frets}`
          return (
            <Playable
              key={frets}
              name={name}
              details={detailsOf(voicing)}
              onPlay={() => onPlay(voicing.notes, 'guitar')}
              onInsert={onInsert && (() => onInsert(voicing.notes, 'guitar'))}
            >
              <GuitarDiagram shape={voicing} />
              {voicing.omits.length > 0 && (
                <small>{omitsText(voicing.omits)}</small>
              )}
            </Playable>
          )
        })}
      </ul>
    </section>
  )
}
