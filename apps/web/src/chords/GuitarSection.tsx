import type { Instrument, Note } from '@gakufu/core'
import {
  guitarPlaces,
  guitarVoicings,
  pitchClassName,
  type Guitar,
  type Voicing,
} from '@gakufu/theory'
import { useMemo } from 'react'
import { fretsText, GuitarDiagram } from './GuitarDiagram.tsx'
import { Playable } from './Playable.tsx'
import type { Reading } from './shown.ts'

type Props = {
  reading: Reading
  guitar: Guitar
  onPlay: (notes: Note[], instrument: Instrument) => void
  onInsert: (notes: Note[], instrument: Instrument) => void
}

function voicingsOf({ chord, pitches }: Reading, guitar: Guitar): Voicing[] {
  if (chord) return guitarVoicings(chord, guitar)
  const [note, ...others] = pitches
  return note && others.length === 0 ? guitarPlaces(note, guitar) : []
}

function emptyText({ chord, pitches }: Reading): string {
  if (chord) return `No shape for ${chord.name} fits a hand in this tuning.`
  return pitches.length === 1
    ? 'This note is off the end of the neck.'
    : 'No chord name fits these notes, so there is no shape to show.'
}

export function GuitarSection({ reading, guitar, onPlay, onInsert }: Props) {
  // Working out the shapes for a tuning that isn't standard takes about
  // 10 ms, too long to repeat each time the panel is drawn.
  const voicings = useMemo(() => voicingsOf(reading, guitar), [reading, guitar])
  return (
    <section aria-label="Guitar">
      <h3>Guitar{guitar.capo > 0 && `, capo ${guitar.capo}`}</h3>
      {voicings.length === 0 && <p>{emptyText(reading)}</p>}
      <ul>
        {voicings.map((voicing) => {
          const frets = fretsText(voicing)
          const name = `${reading.chord?.name ?? 'the note'}, frets ${frets}`
          return (
            <Playable
              key={frets}
              name={name}
              onPlay={() => onPlay(voicing.notes, 'guitar')}
              onInsert={() => onInsert(voicing.notes, 'guitar')}
            >
              <GuitarDiagram shape={voicing} />
              {voicing.omits.length > 0 && (
                <small>
                  without {voicing.omits.map(pitchClassName).join(', ')}
                </small>
              )}
            </Playable>
          )
        })}
      </ul>
    </section>
  )
}
