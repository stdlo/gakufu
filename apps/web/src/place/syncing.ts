// Keeps the library and the place in step, by itself: when the app opens,
// a few seconds after a change, when the network is back, and when a score
// is closed. Editing never waits for it, and a place that is down or
// refuses changes nothing in the library.
//
// Every tab of a browser shares one library, so they agree through the
// browser: one lock lets one tab at a time sync, join, or leave; what is
// kept of the place is read from storage under that lock, and again before
// each request; and what one tab's syncing did is told to the others.

import {
  identityOf,
  OtherProtocol,
  PlaceError,
  PlaceLies,
  placeOf,
  sync,
  type LocalLibrary,
  type Place,
  type Synced,
} from '@gakufu/place'
import { listScores, onLibraryChange, writeStored } from '../db.ts'
import {
  choosePlace,
  openLock,
  setStanding,
  standingNow,
  tellSynced,
  type Standing,
} from '../place.ts'
import {
  changeKept,
  clearKept,
  loadKept,
  saveKept,
  type Kept,
} from './identity.ts'
import {
  added,
  forgotten,
  localOf,
  sendingNoted,
  stoodOn,
  taken,
} from './records.ts'

// A place is written to a few seconds after the last change, not at every
// one: a free place takes only so many writes a day.
const AFTER_A_CHANGE = 3000
// How long until a place that was not reached is tried again.
const TRY_AGAIN = 30_000

// The lock held by whichever tab syncs, joins a place, or leaves it.
const ONE_AT_A_TIME = 'gakufu-place'

// What the tabs of this browser tell each other: to stop syncing, since
// the place is being left, or where one's syncing came to.
type Told = { stop: true } | { standing: Standing; wrongFor?: string }
const tabs = new BroadcastChannel('gakufu-place')

let isStarted = false
let running: Promise<void> | undefined
let isAskedAgain = false
let timer: number | undefined
// Ends the sync this tab has under way.
let stopping = new AbortController()

// Whether a score is not open in any tab, asked by taking for a moment
// the lock an editor holds.
function withClosed<T>(id: string, then: (isClosed: boolean) => Promise<T>) {
  return navigator.locks.request(openLock(id), { ifAvailable: true }, (lock) =>
    then(lock !== null),
  )
}

// The library as syncing reads and writes it, until `stopped`: after that
// nothing more is written.
function libraryUntil(stopped: AbortSignal): LocalLibrary {
  const write: typeof writeStored = (id, change) =>
    writeStored(id, (stored) => {
      stopped.throwIfAborted()
      return change(stored)
    })
  return {
    list: async () => (await listScores()).map(localOf),
    isOpen: (id) => withClosed(id, async (isClosed) => !isClosed),
    // The lock is held while the score is replaced, so that an editor
    // opening it meanwhile reads it afterwards.
    take: (id, kept, rev, seen) =>
      withClosed(
        id,
        async (isClosed) =>
          isClosed && write(id, (stored) => taken(stored, id, kept, rev, seen)),
      ),
    standOn: (seen, rev, isSent) =>
      write(seen.id, (stored) => stoodOn(stored, seen, rev, isSent)),
    noteSending: (seen, sending) =>
      write(seen.id, (stored) => sendingNoted(stored, seen, sending)),
    async add(id, kept) {
      await write(id, (stored) => added(stored, id, kept))
    },
    forget: forgetRevisions,
  }
}

// A place that is asked only while it is still this browser's: left in
// any tab, it is asked nothing more, and this tab's sync ends.
function whileKept(place: Place, kept: Kept, stop: AbortController): Place {
  async function still<T>(ask: () => Promise<T>): Promise<T> {
    const now = await loadKept()
    if (now?.address !== kept.address || now.key !== kept.key) stop.abort()
    stop.signal.throwIfAborted()
    return ask()
  }
  return {
    changes: (since) => still(() => place.changes(since)),
    read: (id) => still(() => place.read(id)),
    write: (...written) => still(() => place.write(...written)),
  }
}

function standingOf(error: unknown): Standing {
  if (error instanceof OtherProtocol) return error.isLater ? 'newer' : 'older'
  if (error instanceof PlaceLies) return 'wrong'
  if (!(error instanceof PlaceError)) throw error
  if (error.status === undefined) return 'waiting'
  return error.reason ?? 'refused'
}

// Says where syncing stands, in this tab and in the others.
function say(standing: Standing, wrongFor?: string): void {
  setStanding(standing, wrongFor)
  const told: Told = { standing, ...(wrongFor !== undefined && { wrongFor }) }
  tabs.postMessage(told)
}

async function sayHow(synced: Synced): Promise<void> {
  const [wrongId] = synced.wrong
  if (synced.refused) say(synced.refused)
  else if (wrongId !== undefined) {
    const scores = await listScores()
    say('wrong', scores.find(({ id }) => id === wrongId)?.title)
  } else if (synced.newer.length > 0) say('newer')
  else say(synced.copies > 0 ? 'copied' : 'kept')
}

// Syncs once with the place this browser has, as storage has it now.
async function syncOnce(stop: AbortController): Promise<void> {
  const stopped = stop.signal
  const kept = await loadKept()
  if (!kept || stopped.aborted) return
  if (standingNow() === undefined) setStanding('asking')
  try {
    const place = whileKept(placeOf(kept.address, kept, stopped), kept, stop)
    const library = libraryUntil(stopped)
    const synced = await sync(place, library, kept.sealing, kept.since)
    await changeKept(kept.address, { since: synced.since })
    await sayHow(synced)
  } catch (error) {
    // Stopped by leaving the place: there is nothing to say of it.
    if (stopped.aborted) return
    const standing = standingOf(error)
    say(standing)
    if (standing === 'waiting') syncSoon(TRY_AGAIN)
  } finally {
    tellSynced()
  }
}

// Syncs now, or once more after the sync that is under way.
export function syncNow(): Promise<void> {
  window.clearTimeout(timer)
  if (running) {
    isAskedAgain = true
    return running
  }
  const stop = new AbortController()
  stopping = stop
  running = navigator.locks
    .request(ONE_AT_A_TIME, () => syncOnce(stop))
    .finally(() => {
      running = undefined
      if (isAskedAgain) {
        isAskedAgain = false
        void syncNow()
      }
    })
  return running
}

export function syncSoon(after = AFTER_A_CHANGE): void {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => void syncNow(), after)
}

// Starts syncing with the place this browser has chosen, if it still has
// its keys.
export async function startSyncing(): Promise<void> {
  if (!(await loadKept())) {
    choosePlace(undefined)
    return
  }
  if (!isStarted) {
    isStarted = true
    onLibraryChange(() => syncSoon())
    window.addEventListener('online', () => void syncNow())
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void syncNow()
    })
    tabs.addEventListener('message', ({ data }: MessageEvent<Told>) => {
      if ('stop' in data) return stopping.abort()
      setStanding(data.standing, data.wrongFor)
      tellSynced()
    })
  }
  await syncNow()
}

// Unties every score from the place's revisions: none is in step with any
// place any longer.
async function forgetRevisions(): Promise<void> {
  for (const { id } of await listScores()) {
    await writeStored(id, (stored) => stored && forgotten(stored))
  }
}

// Whether a place has anything of the person the secret is.
export async function hasAnythingOf(
  address: string,
  secret: Uint8Array<ArrayBuffer>,
): Promise<boolean> {
  const listed = await placeOf(address, await identityOf(secret)).changes(0)
  return listed.seq > 0
}

// Takes a place as this browser's, as the person the secret is, and starts
// syncing with it. What an earlier place left on the scores is dropped
// first, so each is met anew.
export async function joinPlace(
  place: { address: string; name: string },
  secret: Uint8Array<ArrayBuffer>,
  hasPasskey: boolean,
): Promise<void> {
  const identity = await identityOf(secret)
  await navigator.locks.request(ONE_AT_A_TIME, async () => {
    await forgetRevisions()
    await saveKept({ ...place, ...identity, since: 0, hasPasskey })
    choosePlace(place.address)
  })
  void startSyncing()
}

// Notes that a passkey made on this device now holds the secret.
export function notePasskey(address: string): Promise<void> {
  return changeKept(address, { hasPasskey: true })
}

// Stops syncing, in every tab, and resolves once nothing more is sent:
// what is kept of the place goes first, so that no tab asks it anything
// more, and the scores are untied from it once the sync that was under way
// has ended. Every score stays in the library, and at the place.
export async function leavePlace(): Promise<void> {
  window.clearTimeout(timer)
  await clearKept()
  stopping.abort()
  const told: Told = { stop: true }
  tabs.postMessage(told)
  await navigator.locks.request(ONE_AT_A_TIME, async () => {
    await forgetRevisions()
    choosePlace(undefined)
  })
  tellSynced()
}
