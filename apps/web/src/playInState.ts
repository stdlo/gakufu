// What playing in is doing now, for the panel to show.

import { useSyncExternalStore } from 'react'
import { lastMeasured } from './microphone.ts'
import type { MidiInstrument } from './midiInput.ts'

export type PlayInState = {
  phase:
    | 'idle'
    | 'starting'
    | 'fetching'
    | 'measuring'
    | 'counting'
    | 'playing'
    | 'recording'
    | 'transcribing'
    | 'steps'
  // How much of a recorded take has been transcribed, from 0 to 1.
  progress: number
  // What went wrong, or what the owner should know, in plain words.
  message: string | undefined
  instruments: MidiInstrument[]
  // When the microphone's delay was last measured.
  delayMeasured: Date | undefined
}

let state: PlayInState = {
  phase: 'idle',
  progress: 0,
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

// Whether a take is being counted in, played, or recorded: whether what
// is played now is heard.
export function isHearing(): boolean {
  return ['counting', 'playing', 'recording'].includes(state.phase)
}

// Whether a take is starting, being counted in, played, or transcribed,
// when nothing else may change the score.
export function isTaking(): boolean {
  return state.phase !== 'idle' && state.phase !== 'steps'
}
