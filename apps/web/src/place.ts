// Whether a place keeps the library beyond this browser, and where that
// stands. This is all of it that every visitor loads: the rest is fetched
// once a place is chosen, or its panel opened.

import { useSyncExternalStore } from 'react'

// Where syncing with the place stands.
export type Standing =
  | 'asking'
  | 'kept'
  | 'waiting'
  | 'down'
  | 'copied'
  | 'full'
  | 'tooLarge'
  | 'clock'
  | 'noNewKeys'
  | 'blocked'
  | 'refused'
  | 'wrong'
  | 'newer'
  | 'older'

const STANDING_WORDS: Record<Standing, string> = {
  asking: 'Asking the place.',
  kept: 'Kept at the place.',
  waiting: 'Waiting for the network.',
  down: 'The place is down. Trying again.',
  copied: 'A second copy made.',
  full: 'The place is full.',
  tooLarge: 'A score is too large for the place.',
  clock: 'Check this device’s clock.',
  noNewKeys: 'The place takes no one new.',
  blocked: 'The place has blocked you.',
  refused: 'The place refused.',
  wrong: 'The place gave a wrong answer.',
  newer: 'Reload for a newer Gakufu.',
  older: 'The place is too old for this Gakufu.',
}

// The place's address is kept where it is read without waiting, so that a
// visit with no place asks for nothing more.
const KEY = 'gakufu.place'

type State = {
  address: string | undefined
  standing: Standing | undefined
  // The title of the score a wrong answer was for, when it has one here.
  wrongFor?: string
}

export function wordsOf(standing: Standing): string {
  return STANDING_WORDS[standing]
}

// Where syncing stands, in words, once it has been tried.
export function standingWords(state: State): string | undefined {
  if (state.standing === undefined) return undefined
  if (state.standing === 'wrong' && state.wrongFor !== undefined) {
    return `The place gave a wrong answer for “${state.wrongFor}”.`
  }
  return wordsOf(state.standing)
}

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

export function hasPlace(): boolean {
  return state.address !== undefined
}

export function choosePlace(address: string | undefined): void {
  if (address === undefined) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, address)
  set({ address, standing: undefined })
}

export function standingNow(): Standing | undefined {
  return state.standing
}

export function setStanding(standing: Standing, wrongFor?: string): void {
  // That a second copy was made stays said until the page is opened again.
  const isOver = standing === 'kept' || standing === 'asking'
  if (state.standing === 'copied' && isOver) return
  set({
    address: state.address,
    standing,
    ...(wrongFor !== undefined && { wrongFor }),
  })
}

export function onSynced(listener: () => void): () => void {
  libraryListeners.add(listener)
  return () => libraryListeners.delete(listener)
}

export function tellSynced(): void {
  for (const listener of libraryListeners) listener()
}

function syncSoon(): void {
  if (state.address === undefined) return
  void import('./place/syncing.ts').then(({ syncSoon }) => syncSoon())
}

// The lock a tab holds for as long as it has a score open in its editor.
// Every tab of this browser asks for it before syncing replaces that score.
export function openLock(id: string): string {
  return `gakufu-open-${id}`
}

// The longest a sync keeps a score's lock while it replaces the score, in
// milliseconds, counted from before it asked for the lock. One that has
// had it longer writes nothing to the score.
export const REPLACING_LASTS = 2000

// How long an editor waits for its score's lock before it takes it: longer
// than a sync that is running keeps it. A sync that has kept it that long
// is in a tab the browser has suspended.
const GONE_AFTER = 5000

// Holds a lock as the editors of every tab share it, and resolves with
// what lets it go. It rejects once `waited` says the wait is over.
function share(name: string, waited?: AbortSignal): Promise<() => void> {
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(
        name,
        { mode: 'shared', signal: waited },
        () => new Promise<void>((letGo) => resolve(letGo)),
      )
      .catch(reject)
  })
}

// Holds a score's lock for an editor. One that a suspended tab's sync has
// kept is taken from it, and let go at once for the editors to share: a
// lock can be taken only as one tab's alone.
async function heldForEditor(name: string): Promise<() => void> {
  const waited = new AbortController()
  const timer = window.setTimeout(() => waited.abort(), GONE_AFTER)
  try {
    return await share(name, waited.signal)
  } catch (error) {
    if (!waited.signal.aborted) throw error
    await navigator.locks.request(name, { steal: true }, async () => undefined)
    return await heldForEditor(name)
  } finally {
    window.clearTimeout(timer)
  }
}

// How many scores this page holds open: one, but for the moment in which
// the next is opened while the last is still being stored.
let heldOpen = 0

// Says to every tab of this browser that a score is open in an editor,
// which saves over what is stored: until it is let go, no tab's syncing
// puts another device's change in its place. It resolves once that holds,
// with what lets the score go, which lets the place's change to it in.
export async function holdOpen(id: string): Promise<() => void> {
  // A page served over plain HTTP has no locks, and can use no place.
  if (!('locks' in navigator)) return () => undefined
  const letGo = await heldForEditor(openLock(id))
  heldOpen += 1
  return () => {
    heldOpen -= 1
    letGo()
    syncSoon()
  }
}

// A page the browser kept while it was left, and shows again as it was,
// may no longer hold its open score, which a sync may have replaced
// meanwhile. It is loaded again, so that the score is read afresh and held
// anew before any edit.
window.addEventListener('pageshow', (event) => {
  if (event.persisted && heldOpen > 0) location.reload()
})

// Starts syncing where a place is chosen. A place that can't be reached, or
// code for it that can't be fetched, leaves the library as it is.
export function startPlace(): void {
  if (state.address === undefined) return
  import('./place/syncing.ts')
    .then(({ startSyncing }) => startSyncing())
    .catch(() => setStanding('waiting'))
}

// A place chosen or left in another tab is this tab's too: they share one
// library.
window.addEventListener('storage', (event) => {
  if (event.key !== KEY || chosen() === state.address) return
  set({ address: chosen(), standing: undefined })
  tellSynced()
  startPlace()
})
