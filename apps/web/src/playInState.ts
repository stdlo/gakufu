// What playing in is doing now, for the panel to show.

import { useSyncExternalStore } from 'react'
import { lastMeasured } from './microphone.ts'
import { refuse } from './editor.ts'
import type { MidiInstrument } from './midiInput.ts'
import { getEditor, setEditor } from './store.ts'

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

// Says why playing in did not start, or wrote nothing: in the panel, and
// on the status line when the panel is closed, as it may be while a
// recording is written down.
export function sayRefusal(message: string): void {
  setPlayIn({ message })
  const panel = document.getElementById('play-in')
  if (panel?.matches(':popover-open')) return
  setEditor(refuse(getEditor(), message))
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

// Whether a take is being counted in, played, or recorded, so that what is
// played now is heard.
export function isHearing(): boolean {
  return ['counting', 'playing', 'recording'].includes(state.phase)
}

// Whether what was recorded is being written down.
export function isWritingDown(): boolean {
  return state.phase === 'transcribing'
}

// Whether a take is starting, being counted in, played, or written down,
// when nothing else may change the score.
export function isTaking(): boolean {
  return state.phase !== 'idle' && state.phase !== 'steps'
}
