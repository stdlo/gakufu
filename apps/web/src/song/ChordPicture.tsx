import { GuitarDiagram } from '../chords/GuitarDiagram.tsx'
import { PianoKeys } from '../chords/PianoKeys.tsx'
import type { ChordShown } from './chordShapes.ts'

// The shape of a chord. A small keyboard has no room for the names of its keys.
export function ChordPicture(props: { shown: ChordShown; isSmall?: boolean }) {
  const { shown, isSmall = false } = props
  return shown.on === 'guitar' ? (
    <GuitarDiagram shape={shown.shape} />
  ) : (
    <PianoKeys pitches={shown.pitches} showNames={!isSmall} />
  )
}
