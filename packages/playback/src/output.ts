// Where the page's sound goes. Everything that plays shares one, and so
// one audio clock: a click, the notes played to it, and what a microphone
// hears can be timed against each other.

import { createMaster } from './voices.ts'

export type Output = { context: AudioContext; master: AudioNode }

let output: Output | undefined

// The browser keeps the sound off until the context is resumed from a
// click or a key press.
export function audioOutput(): Output {
  if (!output) {
    const context = new AudioContext()
    output = { context, master: createMaster(context) }
  }
  return output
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
