// Playing one chord of a song, in place of the one before.

import { Player } from '@gakufu/playback'
import { inWords } from '../pointer.ts'
import { whyNoSound } from '../soundNotices.ts'
import type { ChordShown } from './chordShapes.ts'

const SECONDS = 1.5

const player = new Player()

export function hush(): void {
  player.stop()
}

// Plays a chord, and resolves with why no sound came, or with nothing once it
// has.
export async function playChord({
  midis,
  on,
}: ChordShown): Promise<string | undefined> {
  player.load({
    notes: midis.map((midi) => ({
      start: 0,
      length: SECONDS,
      midi,
      instrument: on,
      sound: on,
      source: { part: 0, staff: 0, measure: 0, voice: 0, event: 0 },
    })),
    measures: [],
    pedals: [],
    length: SECONDS,
  })
  try {
    await player.play(0)
    return undefined
  } catch (error) {
    return inWords(whyNoSound(error))
  }
}
