// Whether a place keeps the library beyond this browser, and where that
// stands. This is all of it that every visitor loads: the rest is fetched
// once a place is chosen, or its panel opened.

import { useSyncExternalStore } from 'react'

// Where syncing with the place stands, once it has been tried.
export type Standing =
  | 'kept'
  | 'waiting'
  | 'copied'
  | 'full'
  | 'tooLarge'
  | 'refused'
  | 'wrong'
  | 'newer'

export const STANDING_WORDS: Record<Standing, string> = {
  kept: 'Kept at the place.',
  waiting: 'Waiting for the network.',
  copied: 'A second copy made.',
  full: 'The place is full.',
  tooLarge: 'A score is too large for the place.',
  refused: 'The place refused.',
  wrong: 'The place gave a wrong answer.',
  newer: 'Reload for a newer Gakufu.',
}

// The place's address is kept where it is read without waiting, so that a
// visit with no place asks for nothing more.
const KEY = 'gakufu.place'

type State = { address: string | undefined; standing: Standing | undefined }

function chosen(): string | undefined {
  try {
    return localStorage.getItem(KEY) ?? undefined
  } catch {
    // A browser that keeps nothing has no place.
    return undefined
  }
}

let state: State = { address: chosen(), standing: undefined }
const listeners = new Set<() => void>()
// What is told once syncing has changed the library.
const libraryListeners = new Set<() => void>()
// The score open in the editor, which saves over what is stored.
let openScore: string | undefined

function set(next: State): void {
  state = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function usePlace(): State {
  return useSyncExternalStore(subscribe, () => state)
}

export function choosePlace(address: string | undefined): void {
  if (address === undefined) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, address)
  set({ address, standing: undefined })
}

export function setStanding(standing: Standing): void {
  // That a second copy was made stays said until the page is opened again.
  if (state.standing === 'copied' && standing === 'kept') return
  set({ ...state, standing })
}

export function onSynced(listener: () => void): () => void {
  libraryListeners.add(listener)
  return () => libraryListeners.delete(listener)
}

export function tellSynced(): void {
  for (const listener of libraryListeners) listener()
}

export function isOpenScore(id: string): boolean {
  return id === openScore
}

// Notes which score the editor has open, or that it has none. Closing one
// lets the place's change to it in.
export function setOpenScore(id: string | undefined): void {
  openScore = id
  if (id === undefined && state.address !== undefined) {
    void import('./place/syncing.ts').then(({ syncSoon }) => syncSoon())
  }
}

// Starts syncing where a place is chosen. A place that can't be reached, or
// code for it that can't be fetched, leaves the library as it is.
export function startPlace(): void {
  if (state.address === undefined) return
  import('./place/syncing.ts')
    .then(({ startSyncing }) => startSyncing())
    .catch(() => setStanding('waiting'))
}
