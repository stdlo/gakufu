// A score as a MIDI file. It is fetched apart from the page's start, as it
// brings how every mark is played, and the guitar's chord shapes.

import { exportMidi, hasSlashes, type Score } from '@gakufu/core'
import { withSlashChords } from '@gakufu/theory/slashChords'

// The file as it is played: with the chords of its slashes, if it has any.
export function midiFileOf(score: Score): Uint8Array<ArrayBuffer> {
  return exportMidi(hasSlashes(score) ? withSlashChords(score) : score)
}
