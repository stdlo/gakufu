// Playing one chord of a song, in place of the one before.

import type { Sound } from '@gakufu/core'
import {
  areFetched,
  expectSound,
  fetchSounds,
  keepSamples,
  Player,
} from '@gakufu/playback'
import { inWords } from '../pointer.ts'
import { whyNoSound } from '../soundNotices.ts'
import { loadingNotice, notLoadedNotice } from '../sounds.ts'
import { chordNotes, type Keys } from './performance.ts'
import type { Timbre } from './playing.ts'

const SECONDS = 1.5

const player = new Player()

export function hush(): void {
  player.stop()
}

// Plays a chord, and resolves with why no sound came, or with nothing once it
// has. Recordings are not fetched for it.
export async function playChord(
  shown: Keys,
  sound: Sound,
): Promise<string | undefined> {
  player.load({
    notes: chordNotes(shown, sound, { start: 0, end: SECONDS }),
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

// A C as an open guitar has it, which both hands of a piano can play too.
const SHOWN_OFF = [48, 52, 55, 60, 64]

// Plays a chord in a sound, to hear it before it is chosen, once its recordings
// are here. The one that is chosen is kept beside it.
export async function hearSound(
  sound: Sound,
  chosen: Timbre,
  say: (notice: string | undefined) => void,
): Promise<void> {
  expectSound()
  keepSamples(new Set([sound, chosen.sound]))
  say(areFetched([sound]) ? undefined : loadingNotice(sound))
  const unfetched = await fetchSounds([sound])
  say(
    unfetched.length > 0
      ? notLoadedNotice(unfetched)
      : await playChord({ on: chosen.on, midis: SHOWN_OFF }, sound),
  )
}
