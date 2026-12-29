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
  nothingFound,
  OtherProtocol,
  PlaceError,
  PlaceLies,
  placeOf,
  sync,
  type Found,
  type Local,
  type LocalLibrary,
  type NoteReached,
  type Place,
  type Synced,
} from '@gakufu/place'
import {
  forgetNoted,
  listEntries,
  listScores,
  loadScore,
  onLibraryChange,
  writeEntry,
} from '../db.ts'
import {
  choosePlace,
  openLock,
  REPLACING_LASTS,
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
  isSample,
  localOf,
  mayBeSample,
  readAsSeen,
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
// What the sync whose turn ended here had found, and as whose, for the one
// that goes on with it.
let unfinished: { kept: Kept; found: Found } | undefined

// Does `then`, told whether a score is open in no tab's editor. That is
// asked by taking the lock an editor holds, and where it is taken it is
// kept until `then` is done, so that no editor opens the score meanwhile.
// An editor that has waited too long takes the lock from a tab the browser
// has suspended. That tab hears of it when it wakes: where `then` has
// begun, its result is given all the same, and where it has not, the
// score is open.
function withClosed<T>(id: string, then: (isClosed: boolean) => Promise<T>) {
  let done: Promise<T> | undefined
  const begin = (lock: Lock | null) => {
    done ??= then(lock !== null)
    return done
  }
  return navigator.locks
    .request(openLock(id), { ifAvailable: true }, begin)
    .catch((error: unknown) => {
      const isTaken =
        error instanceof DOMException && error.name === 'AbortError'
      if (!done && !isTaken) throw error
      done ??= then(false)
      return done
    })
}

// Whether two are the same person at the same place.
function isSame(one: Kept | undefined, other: Kept | undefined): boolean {
  return one?.address === other?.address && one?.key === other?.key
}

// What a sync asks before each step: it goes on only while the place is
// still this browser's, and its turn is not over. Left in any tab, or out
// of time, the sync ends there; one out of time goes on in another turn,
// with what it has found.
function goingOn(
  kept: Kept,
  found: Found,
  stop: AbortController,
): () => Promise<void> {
  const began = Date.now()
  return async () => {
    const isLeft = !isSame(await loadKept(), kept)
    // By the clock, since a timer stands still in a tab the browser has
    // suspended, which is the tab that must not go on when it wakes.
    const isOver = Date.now() - began > TURN_LASTS
    if (isLeft || isOver) stop.abort()
    if (isOver && !isLeft) {
      // There is more to do than one turn holds. Until it is done, nothing
      // says that all is kept.
      say('asking')
      unfinished = { kept, found }
      void syncNow()
    }
    stop.signal.throwIfAborted()
  }
}

// Every score of the library as syncing sees it. None is read for it but
// the samples: a library is synced after nearly every edit.
async function listLocals(): Promise<Local[]> {
  const entries = await listEntries()
  return Promise.all(
    entries.map(async ({ listed, noted }) => {
      const stored = mayBeSample(listed, noted)
        ? await loadScore(listed.id)
        : undefined
      return localOf(
        listed,
        noted,
        stored !== undefined && isSample(stored.score),
      )
    }),
  )
}

// The library as syncing reads and writes it, each write only where the
// sync may still go on.
function libraryWhile(
  goOn: () => Promise<void>,
  stopped: AbortSignal,
): LocalLibrary {
  const write: typeof writeEntry = async (id, change) => {
    await goOn()
    return writeEntry(id, (entry) => {
      stopped.throwIfAborted()
      return change(entry)
    })
  }
  return {
    list: listLocals,
    read: async (seen) => readAsSeen(await loadScore(seen.id), seen),
    isOpen: (id) => withClosed(id, async (isClosed) => !isClosed),
    async take(id, kept, rev, seen) {
      // Asked before the score is closed to editors, so that it is closed
      // for one write and no longer.
      await goOn()
      const began = Date.now()
      return withClosed(
        id,
        async (isClosed) =>
          isClosed &&
          writeEntry(id, (entry) => {
            stopped.throwIfAborted()
            // By the clock, as a turn is: a tab the browser suspended just
            // here wakes after an editor has taken the score, and writes
            // nothing over what that editor read.
            if (Date.now() - began > REPLACING_LASTS) return undefined
            return taken(entry, id, kept, rev, seen)
          }),
      )
    },
    standOn: (seen, rev, isSent) =>
      write(seen.id, (entry) => stoodOn(entry, seen, rev, isSent)),
    noteSending: (seen, sending) =>
      write(seen.id, (entry) => sendingNoted(entry, seen, sending)),
    async add(id, kept) {
      await write(id, (entry) => added(entry, id, kept))
    },
    async forget() {
      await goOn()
      // No score is known to be kept any longer, so nothing says that all
      // are, and none keeps its mark.
      say('asking')
      await forgetNoted()
      tellSynced()
    },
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
  else if (synced.unsent > 0) say('asking')
  else say(synced.copies > 0 ? 'copied' : 'kept')
}

// Syncs once with the place this browser has, as storage has it now.
async function syncOnce(stop: AbortController): Promise<void> {
  const stopped = stop.signal
  const kept = await loadKept()
  if (!kept || stopped.aborted) return
  if (standingNow() === undefined) setStanding('asking')
  const found =
    unfinished && isSame(unfinished.kept, kept)
      ? unfinished.found
      : nothingFound()
  unfinished = undefined
  try {
    const goOn = goingOn(kept, found, stop)
    const place = placeWhile(placeOf(kept.address, kept, stopped), goOn)
    const library = libraryWhile(goOn, stopped)
    const { address, sealing } = kept
    const note: NoteReached = async (reached) => {
      await goOn()
      await changeKept(address, reached)
    }
    const synced = await sync(place, library, sealing, kept, note, found)
    await sayHow(synced)
    // A change made here meanwhile has a sync due already, and one made
    // elsewhere has none.
    if (synced.unsent > 0 && timer === undefined) syncSoon(TRY_AGAIN)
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
  timer = undefined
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
    await forgetNoted()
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
  timer = undefined
  await clearKept()
  stopping.abort()
  const told: Told = { stop: true }
  tabs.postMessage(told)
  choosePlace(undefined)
  await takeTurn(forgetNoted)
  tellSynced()
}
