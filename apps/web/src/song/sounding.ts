// Playing one chord of a song, or a strum pattern, in place of what was heard
// before.

import type { ClickBeat, PerformedNote, Sound } from '@gakufu/core'
import { areFetched, expectSound, fetchSounds, Player } from '@gakufu/playback'
import type { PlayedPattern } from '@gakufu/song/play'
import { inWords } from '../pointer.ts'
import { whyNoSound } from '../soundNotices.ts'
import { notLoadedNotice } from '../sounds.ts'
import { keepOnly, needNoWait, tellLoading, waitFor } from '../soundsReady.ts'
import { chordNotes, patternNotes, type Keys } from './performance.ts'
import type { Timbre } from './playing.ts'

const SECONDS = 1.5

// A C as an open guitar has it, which both hands of a piano can play too.
const SHOWN_OFF = [48, 52, 55, 60, 64]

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
  notes: PerformedNote[],
  length = SECONDS,
  clicks: ClickBeat[] = [],
): Promise<string | undefined> {
  player.load({ notes, measures: [], pedals: [], length })
  try {
    await player.play(0, clicks)
    return undefined
  } catch (error) {
    return inWords(whyNoSound(error))
  }
}

// Waits until the sound of some notes is ready, or has been waited for long
// enough, and says how far that is, and why it is not the one that is chosen.
async function waitToHear(
  notes: PerformedNote[],
  sound: Sound,
  say: Say,
  signal: AbortSignal,
): Promise<void> {
  let notice: string | undefined
  if (!needNoWait(notes)) {
    expectSound()
    notice = await waitFor({ sounds: [sound], notes }, say, signal)
  }
  if (!signal.aborted) say(notice)
}

// Plays a chord once its sound is there, and says why where none came.
export async function playChord(
  shown: Keys,
  sound: Sound,
  say: Say,
): Promise<void> {
  const signal = hearNext()
  const notes = chordNotes(shown, sound, { start: 0, end: SECONDS })
  await waitToHear(notes, sound, say, signal)
  if (signal.aborted) return
  const why = await heard(notes)
  if (why) say(why)
}

// Plays a strum pattern on a chord to a click on its beats, and tells which of
// its steps it is at, counted on from round to round, and with nothing that it
// is over.
export async function playPatternOn(
  pattern: PlayedPattern,
  { on, sound }: Timbre,
  shown: Keys | undefined,
  say: Say,
  onStep: (step: number | undefined) => void,
): Promise<void> {
  const signal = hearNext()
  const { beats, length, secondsInStep } = pattern
  const keys = shown ?? { on, midis: SHOWN_OFF }
  const notes = patternNotes(pattern, keys, sound)
  await waitToHear(notes, sound, say, signal)
  if (signal.aborted) return
  const why = await heard(notes, length, beats)
  if (signal.aborted) return
  if (why) {
    say(why)
    return
  }
  const last = Math.round(length / secondsInStep) - 1
  let step: number | undefined
  requestAnimationFrame(function follow() {
    const isOver = signal.aborted || !player.isPlaying
    const at = Math.min(Math.floor(player.position / secondsInStep), last)
    const now = isOver ? undefined : at
    if (now !== step) onStep(now)
    step = now
    if (!isOver) requestAnimationFrame(follow)
  })
}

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
