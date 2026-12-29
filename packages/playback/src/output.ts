// Where the page's sound goes. Everything that plays shares one, and so
// one audio clock: a click, the notes played to it, and what a microphone
// hears can be timed against each other.

import type { PerformedNote, Sound } from '@gakufu/core'
import { layersFor } from './layers.ts'
import { fetchSamples, samplesOf } from './samples.ts'
import { isImported, isSampled } from './sounds.ts'
import { createMaster } from './voices.ts'

export type Output = { context: AudioContext; master: AudioNode }

let output: Output | undefined

// The browser keeps the sound off until the context is resumed from a
// click or a key press.
export function audioOutput(): Output {
  if (!output) {
    const context = new AudioContext()
    output = { context, master: createMaster(context) }
    setAudioSession('playback')
  }
  return output
}

// The Audio Session API, which only Safari has so far, so TypeScript's
// own types leave it out.
declare global {
  interface Navigator {
    readonly audioSession?: {
      type:
        | 'auto'
        | 'playback'
        | 'transient'
        | 'transient-solo'
        | 'ambient'
        | 'play-and-record'
    }
  }
}

// Says what the page's sound is for, where the browser asks. An iPhone or
// iPad takes sound from the Web Audio API for sound that goes with
// something else, which the silent switch turns off, unless the page says
// it is what is being listened to. With a microphone open it has to say
// that it both plays and records, or it is given no microphone. The cost
// is the same as for any music app: other apps' sound stops while this
// page plays.
export function setAudioSession(type: 'playback' | 'play-and-record'): void {
  if (navigator.audioSession) navigator.audioSession.type = type
}

// Asks the browser for sound now, for what will be played once its
// recordings have come: a browser lets only a click or a key press turn
// its sound on, and by then the press is over. Whether the sound came on
// is for `Player.play` to say.
export function expectSound(): void {
  audioOutput()
    .context.resume()
    .catch(() => undefined)
}

// What a note says of the sound it is played in.
export type Sounded = Pick<
  PerformedNote,
  'instrument' | 'sound' | 'midi' | 'velocity'
>

// Whether these notes can be played in their sounds as they are, with
// nothing to fetch or to read first.
export function areReady(notes: Sounded[]): boolean {
  return notes.every((note) => {
    const { instrument, sound = instrument } = note
    if (isImported(sound)) return layersFor(sound, note) !== undefined
    return !isSampled(sound) || samplesOf(sound) !== undefined
  })
}

// Fetches the recordings of those of these sounds that are played from
// recordings, and settles with the ones whose recordings couldn't be
// fetched, which play as the sounds made here until they can be.
export async function fetchSounds(sounds: Iterable<Sound>): Promise<Sound[]> {
  const sampled = [...new Set(sounds)].filter(isSampled)
  if (sampled.length === 0) return []
  const { context } = audioOutput()
  const fetched = await Promise.allSettled(
    sampled.map((sound) => fetchSamples(sound, context)),
  )
  return sampled.filter((_, index) => fetched[index]?.status === 'rejected')
}

// Longer than a slow output, such as headphones without a wire, takes to
// start.
const PATIENCE_MILLISECONDS = 3000

// Said of a sound that the browser neither starts nor refuses.
export class SoundOff extends Error {}

// Turns the sound on. A browser that waits for the page to be touched first,
// or whose sound output has failed, may leave the context asleep and say
// nothing, so waiting for it ends in a `SoundOff`.
export async function turnOn(context: AudioContext): Promise<void> {
  const { promise: asleep, reject } = Promise.withResolvers<never>()
  const timer = setTimeout(
    () => reject(new SoundOff('The audio context did not start')),
    PATIENCE_MILLISECONDS,
  )
  try {
    await Promise.race([context.resume(), asleep])
  } finally {
    clearTimeout(timer)
  }
}
