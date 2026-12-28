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
