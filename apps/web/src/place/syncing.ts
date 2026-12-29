// Keeps the library and the place in step, by itself: when the app opens,
// a few seconds after a change, when the network is back, and when a score
// is closed. Editing never waits for it, and a place that is down or
// refuses changes nothing in the library.
//
// Every tab of a browser shares one library, so they agree through the
// browser: one tab at a time syncs or joins, each in its turn; what is
// kept of the place is read from storage in that turn, and again before
// each request and each write; and what one tab's syncing did is told to
// the others. Leaving waits for no tab: what is kept of the place goes
// first, and without it no tab asks the place or writes anything more.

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
import { inTurn, takeTurn, TURN_LASTS } from './turns.ts'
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
// How long until a place that was not reached, or is down, is tried again.
const TRY_AGAIN = 30_000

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

// Does `then`, told whether a score is open in no tab's editor. That is
// asked by taking the lock an editor holds, and where it is taken it is
// kept until `then` is done, so that no editor opens the score meanwhile.
function withClosed<T>(id: string, then: (isClosed: boolean) => Promise<T>) {
  return navigator.locks.request(openLock(id), { ifAvailable: true }, (lock) =>
    then(lock !== null),
  )
}

// What a sync asks before each step: it goes on only while the place is
// still this browser's, and its turn is not over. Left in any tab, or out
// of time, the sync ends there; one out of time goes on in another turn.
function goingOn(kept: Kept, stop: AbortController): () => Promise<void> {
  const began = Date.now()
  return async () => {
    const now = await loadKept()
    const isLeft = now?.address !== kept.address || now.key !== kept.key
    // By the clock, since a timer stands still in a tab the browser has
    // suspended, which is the tab that must not go on when it wakes.
    const isOver = Date.now() - began > TURN_LASTS
    if (isLeft || isOver) stop.abort()
    if (isOver && !isLeft) void syncNow()
    stop.signal.throwIfAborted()
  }
}

// The library as syncing reads and writes it, each write only where the
// sync may still go on.
function libraryWhile(
  goOn: () => Promise<void>,
  stopped: AbortSignal,
): LocalLibrary {
  const write: typeof writeStored = async (id, change) => {
    await goOn()
    return writeStored(id, (stored) => {
      stopped.throwIfAborted()
      return change(stored)
    })
  }
  return {
    list: async () => (await listScores()).map(localOf),
    isOpen: (id) => withClosed(id, async (isClosed) => !isClosed),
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

// A place that is asked only where the sync may still go on.
function placeWhile(place: Place, goOn: () => Promise<void>): Place {
  async function asked<T>(ask: () => Promise<T>): Promise<T> {
    await goOn()
    return ask()
  }
  return {
    changes: (since) => asked(() => place.changes(since)),
    read: (...read) => asked(() => place.read(...read)),
    write: (...written) => asked(() => place.write(...written)),
  }
}

function standingOf(error: unknown): Standing {
  if (error instanceof OtherProtocol) return error.isLater ? 'newer' : 'older'
  if (error instanceof PlaceLies) return 'wrong'
  if (!(error instanceof PlaceError)) throw error
  if (error.status === undefined) return 'waiting'
  // A fault of the place's own is not its refusal.
  if (error.status >= 500) return 'down'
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
    const goOn = goingOn(kept, stop)
    const place = placeWhile(placeOf(kept.address, kept, stopped), goOn)
    const library = libraryWhile(goOn, stopped)
    const { since, store } = kept
    const synced = await sync(place, library, kept.sealing, { since, store })
    await changeKept(kept.address, {
      since: synced.since,
      store: synced.store,
    })
    await sayHow(synced)
  } catch (error) {
    // Stopped by leaving the place, or at the end of its turn: there is
    // nothing to say of it.
    if (stopped.aborted) return
    const standing = standingOf(error)
    say(standing)
    if (standing === 'waiting' || standing === 'down') syncSoon(TRY_AGAIN)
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
  running = inTurn((taken) => {
    // Another tab took this one for gone: it syncs in this one's place.
    taken.addEventListener('abort', () => stop.abort())
    return syncOnce(stop)
  }).finally(() => {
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

// Whether a place knows the person the secret is.
export async function isKnownAt(
  address: string,
  secret: Uint8Array<ArrayBuffer>,
): Promise<boolean> {
  const listed = await placeOf(address, await identityOf(secret)).changes(0)
  return listed.known
}

// Takes a place as this browser's, as the person the secret is, and starts
// syncing with it. The person is made known there first, so that a place
// with no room says so before it is taken, and so that the words bring
// the person back on another device before any score is sent. What an
// earlier place left on the scores is dropped, so each is met anew.
export async function joinPlace(
  place: { address: string; name: string },
  secret: Uint8Array<ArrayBuffer>,
  hasPasskey: boolean,
): Promise<void> {
  const identity = await identityOf(secret)
  await placeOf(place.address, identity).makeKnown()
  await inTurn(async () => {
    await forgetRevisions()
    const reached = { since: 0, store: undefined }
    await saveKept({ ...place, ...identity, ...reached, hasPasskey })
    choosePlace(place.address)
  })
  void startSyncing()
}

// Notes that a passkey made on this device now holds the secret.
export function notePasskey(address: string): Promise<void> {
  return changeKept(address, { hasPasskey: true })
}

// Leaves the place, at once and in every tab. What is kept of the place
// goes first: without it no tab asks the place or writes anything more,
// one that the browser suspended and wakes later included. The turn is
// then taken from whichever tab has it, to untie the scores from the
// place. Every score stays in the library, and at the place.
export async function leavePlace(): Promise<void> {
  window.clearTimeout(timer)
  await clearKept()
  stopping.abort()
  const told: Told = { stop: true }
  tabs.postMessage(told)
  choosePlace(undefined)
  await takeTurn(forgetRevisions)
  tellSynced()
}
