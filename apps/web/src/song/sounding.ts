// Playing one chord of a song, in place of the one before.

import type { Sound } from '@gakufu/core'
import { areFetched, expectSound, fetchSounds, Player } from '@gakufu/playback'
import { inWords } from '../pointer.ts'
import { whyNoSound } from '../soundNotices.ts'
import { notLoadedNotice } from '../sounds.ts'
import { keepOnly, needNoWait, tellLoading, waitFor } from '../soundsReady.ts'
import { chordNotes, type Keys } from './performance.ts'
import type { Timbre } from './playing.ts'

const SECONDS = 1.5

const player = new Player()

// What is waited for to be heard. Only the last thing asked for is.
let hearing: AbortController | undefined

function hearNext(): AbortSignal {
  hearing?.abort()
  hearing = new AbortController()
  return hearing.signal
}

export function hush(): void {
  hearing?.abort()
  player.stop()
}

type Say = (notice: string | undefined) => void

// Plays notes, and settles with why no sound came, or with nothing once it has.
async function heard(
  notes: ReturnType<typeof chordNotes>,
): Promise<string | undefined> {
  player.load({
    notes,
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

// Plays a chord once its sound is ready, or has been waited for long enough,
// and says how far that is, and why no sound came or not the one that is chosen.
export async function playChord(
  shown: Keys,
  sound: Sound,
  say: Say,
): Promise<void> {
  const signal = hearNext()
  const notes = chordNotes(shown, sound, { start: 0, end: SECONDS })
  let notice: string | undefined
  if (!needNoWait(notes)) {
    expectSound()
    notice = await waitFor({ sounds: [sound], notes }, say, signal)
    if (signal.aborted) return
  }
  say(notice)
  const why = await heard(notes)
  if (why) say(why)
}

// A C as an open guitar has it, which both hands of a piano can play too.
const SHOWN_OFF = [48, 52, 55, 60, 64]

// Plays a chord in a sound, to hear it before it is chosen, once its recordings
// are here. The one that is chosen is kept beside it.
export async function hearSound(
  sound: Sound,
  chosen: Timbre,
  say: Say,
): Promise<void> {
  const signal = hearNext()
  expectSound()
  keepOnly([sound, chosen.sound])
  say(undefined)
  const loaded = new AbortController()
  if (!areFetched([sound])) {
    tellLoading([sound], say, AbortSignal.any([loaded.signal, signal]))
  }
  const unfetched = await fetchSounds([sound])
  loaded.abort()
  if (signal.aborted) return
  const shown = { on: chosen.on, midis: SHOWN_OFF }
  say(
    unfetched.length > 0
      ? notLoadedNotice(unfetched)
      : await heard(chordNotes(shown, sound, { start: 0, end: SECONDS })),
  )
}
