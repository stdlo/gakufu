// What playing in is doing now, for the panel to show.

import { useSyncExternalStore } from 'react'
import { lastMeasured } from './microphone.ts'
import type { MidiInstrument } from './midiInput.ts'

export type PlayInState = {
  phase:
    | 'idle'
    | 'starting'
    | 'measuring'
    | 'counting'
    | 'playing'
    | 'steps'
    // What was played is put right, on the screen of the tools.
    | 'correcting'
  // What went wrong, or what the user should know, in plain words.
  message: string | undefined
  instruments: MidiInstrument[]
  // When the microphone's delay was last measured.
  delayMeasured: Date | undefined
}

let state: PlayInState = {
  phase: 'idle',
  message: undefined,
  instruments: [],
  delayMeasured: lastMeasured(),
}
const listeners = new Set<() => void>()

export function setPlayIn(change: Partial<PlayInState>): void {
  state = { ...state, ...change }
  for (const listener of listeners) listener()
}

export function usePlayIn(): PlayInState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}

// Whether anything is running or starting.
export function isBusy(): boolean {
  return state.phase !== 'idle'
}

// Whether a take is starting, being played, or put right, when nothing else may
// change the score.
export function isTaking(): boolean {
  return state.phase !== 'idle' && state.phase !== 'steps'
}
