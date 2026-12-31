// Whether a place keeps the library beyond this browser, and where that
// stands. This is all of it that every visitor loads: the rest is fetched
// once a place is chosen, or its panel opened.

import type { Reason } from '@gakufu/place/protocol'
import { useSyncExternalStore } from 'react'

// Where syncing with the place stands.
export type Standing =
  | 'asking'
  | 'kept'
  | 'behind'
  | 'pagesWait'
  | 'waiting'
  | 'down'
  | 'noAnswer'
  | 'copied'
  | 'full'
  | 'deviceFull'
  | 'tooLarge'
  | 'refused'
  | 'wrong'
  | 'newer'
  | 'older'
  | 'noWords'
  | 'failed'
  | Reason

export const WAITING = 'Not synced yet. Waiting for the network.'

// The place's address is kept where it is read without waiting, so that a
// visit with no place asks for nothing more.
const KEY = 'gakufu.place'

type State = {
  address: string | undefined
  standing: Standing | undefined
  // That in words, once syncing has been tried.
  says?: string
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

export function placeNow(): State {
  return state
}

export function addressNow(): string | undefined {
  return state.address
}

// Tells of a place that is chosen or left, of how syncing stands, and of each
// score that is let go.
export const onPlaceChange = subscribe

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

export function setStanding(standing: Standing, says: string): void {
  // That a second copy was made stays said until the page is opened again.
  const isOver = ['kept', 'asking', 'behind', 'pagesWait', 'noWords'].includes(
    standing,
  )
  if (state.standing === 'copied' && isOver) return
  set({ address: state.address, standing, says })
}

// What is wrong with syncing, in words, and nothing while all is well, or only
// some pages wait: each score's row then says it.
export function useSyncProblem(): string | undefined {
  const { standing, says } = usePlace()
  const isWell = ['kept', 'asking', 'pagesWait'].includes(standing ?? 'kept')
  return isWell ? undefined : says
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

// How long opening a score waits for the place, in milliseconds. What it
// answers later is taken by the score while it is open.
const ASK_WITHIN = 1000

// Asks the place for what is newer before a score is opened, so that it is
// opened as another device left it. A place that can't be reached is not
// waited for.
export async function askFirst(): Promise<void> {
  const { address, standing } = state
  const isAway = ['waiting', 'down', 'noAnswer', 'dayOver'].includes(
    standing ?? '',
  )
  if (address === undefined || isAway || !navigator.onLine) return
  await Promise.race([
    import('./place/syncing.ts').then(({ askPlace }) => askPlace()),
    new Promise((resolve) => setTimeout(resolve, ASK_WITHIN)),
  ]).catch(() => undefined)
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

export function isAnyHeld(): boolean {
  return heldOpen > 0
}

// A score that is held open. `letGo` ends that. `renew` lets it go and holds
// it again, after a sync that waits to replace it has.
export type Held = { letGo: () => void; renew: () => Promise<void> }

// Says to every tab of this browser that a score is open in an editor,
// which saves over what is stored: until it is let go, no tab's syncing
// puts another device's change in its place. It resolves once that holds.
export async function holdOpen(id: string): Promise<Held> {
  // A page served over plain HTTP has no locks, and can use no place.
  if (!('locks' in navigator)) {
    return { letGo: () => undefined, renew: async () => undefined }
  }
  const name = openLock(id)
  let letLockGo = await heldForEditor(name)
  heldOpen += 1
  return {
    letGo() {
      heldOpen -= 1
      letLockGo()
      for (const listener of listeners) listener()
      syncSoon()
    },
    async renew() {
      // Asked for before it is let go, it is had again right after whoever
      // waits for it now.
      const again = heldForEditor(name)
      letLockGo()
      letLockGo = await again
    },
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
    .catch(() => setStanding('waiting', WAITING))
}

// Tries again at once what there was no room for, after something was taken off
// this device.
export function syncIntoRoom(): void {
  if (state.address === undefined) return
  void import('./place/syncing.ts').then(({ syncIntoRoom }) => syncIntoRoom())
}

// Syncs now where a place is chosen, and resolves once that is over, however it
// ended.
export async function syncThrough(): Promise<void> {
  if (state.address === undefined) return
  try {
    const syncing = await import('./place/syncing.ts')
    await syncing.syncThrough()
  } catch {
    setStanding('waiting', WAITING)
  }
}

// A place chosen or left in another tab is this tab's too: they share one
// library.
window.addEventListener('storage', (event) => {
  if (event.key !== KEY || chosen() === state.address) return
  set({ address: chosen(), standing: undefined })
  tellSynced()
  startPlace()
})
