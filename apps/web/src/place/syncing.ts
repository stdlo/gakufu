// Keeps the library and the place in step, by itself: when the app or a
// score opens, a few seconds after a change, when the network is back, when
// a score is closed, when the window gets the focus, and now and then while
// the page is in view. Editing never waits for it, and a place that is down
// or refuses changes nothing in the library.
//
// Every tab of a browser shares one library, so they agree through the
// browser: one tab at a time syncs or joins, each in its turn; what is
// kept of the place is read from storage in that turn, and again before
// each request and each write; and what one tab's syncing did is told to
// the others. Leaving waits for no tab: what is kept of the place goes
// first, and without it no tab asks the place or writes anything more.

import {
  DeviceError,
  identityOf,
  nothingFound,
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
  clearDeleted,
  forgetNoted,
  listEntries,
  listScores,
  loadScore,
  newId,
  onLibraryChange,
  writeEntry,
} from '../db.ts'
import {
  addressNow,
  choosePlace,
  hasPlace,
  isAnyHeld,
  openLock,
  REPLACING_LASTS,
  setStanding,
  standingNow,
  tellSynced,
  type Standing,
} from '../place.ts'
import { loadPiece } from '../book/books.ts'
import { loadSong } from '../song/songs.ts'
import type { Beside } from '../besides.ts'
import { noteFeatures } from '../features.ts'
import { askAside } from '../stepAside.ts'
import {
  changeKept,
  clearKept,
  loadKept,
  saveKept,
  type Kept,
} from './identity.ts'
import { localOfBeside, withBesides } from './besideRecords.ts'
import { refusals, unstored } from './refusals.ts'
import { standingOf, wordsFor, wordsOf } from './standingWords.ts'
import { inTurn, takeTurn, TURN_LASTS } from './turns.ts'
import {
  added,
  isSample,
  joined,
  localGone,
  localOf,
  mayBeSample,
  readAsSeen,
  sendingNoted,
  stoodOn,
  taken,
  waitingNoted,
} from './records.ts'

// A place is written to a few seconds after the last change, not at every
// one: a free place takes only so many writes a day.
const AFTER_A_CHANGE = 3000
// How far apart at least the syncs are that writing in an open score brings.
// One after each pause would use several times as many of the writes that a free
// place takes in a day. What is open is synced at once when it is closed, or
// when the page is put away.
const WHILE_WRITING = 60_000
// How long until a place that was not reached, or is down, is tried again.
const TRY_AGAIN = 30_000
// How often a page in view asks the place what another device changed. With
// nothing changed that is one request, of the 100,000 a day that a free
// place answers.
const ASK_EVERY = 60_000
// How long after the last sync began a window that gets the focus asks
// again, for one that gets it again and again.
const ASK_ON_FOCUS_AFTER = 10_000
// How long the editors that have a score open have to let go of it.
const ASIDE_WITHIN = 1000

// What the tabs of this browser tell each other: to stop syncing, since
// the place is being left, to let go of a score that is open, for another
// device's change to it, or where one's syncing came to.
type Told =
  | { stop: true }
  | { aside: string }
  | { standing: Standing; says: string }
const tabs = new BroadcastChannel('gakufu-place')

let isStarted = false
let running: Promise<void> | undefined
let isAskedAgain = false
let timer: number | undefined
// Ends the sync this tab has under way.
let stopping = new AbortController()
// What the last sync here had found, and as whose, where its turn ended first,
// for the one that goes on with it.
let cutShort: { kept: Kept; found: Found } | undefined
// When the last sync here began, and the last that sent something or would have.
let lastBegan = 0
let lastSent = 0

// Does `then`, told whether a score is open in no tab's editor. That is
// asked by taking the lock an editor holds, as `options` ask for it, and
// where it is taken it is kept until `then` is done, so that no editor
// opens the score meanwhile.
// An editor that has waited too long takes the lock from a tab the browser
// has suspended. That tab hears of it when it wakes: where `then` has
// begun, its result is given all the same, and where it has not, the
// score is open.
function withClosed<T>(
  id: string,
  then: (isClosed: boolean) => Promise<T>,
  options: LockOptions = { ifAvailable: true },
): Promise<T> {
  let done: Promise<T> | undefined
  const begin = (lock: Lock | null) => {
    done ??= then(lock !== null)
    return done
  }
  return navigator.locks
    .request(openLock(id), options, begin)
    .catch((error: unknown) => {
      const isTaken =
        error instanceof DOMException && error.name === 'AbortError'
      if (!done && !isTaken && !options.signal?.aborted) throw error
      done ??= then(false)
      return done
    })
}

// Does `then` as `withClosed` does, for a score that is open: once every
// editor that has it has let go of it for that long, or, told that it is
// still open, once one has not in time.
async function withEditorsAside<T>(
  id: string,
  then: (isClosed: boolean) => Promise<T>,
): Promise<T> {
  const askEditors = async () => {
    // It is answered once the browser has the request for the lock, so that
    // an editor that asks for the lock again has it after that.
    await navigator.locks.query()
    askAside(id)
    const told: Told = { aside: id }
    tabs.postMessage(told)
  }
  const signal = AbortSignal.timeout(ASIDE_WITHIN)
  const [done] = await Promise.all([
    withClosed(id, then, { signal }),
    askEditors(),
  ])
  return done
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
      cutShort = { kept, found }
      void syncNow()
    }
    stop.signal.throwIfAborted()
  }
}

// Everything of the library as syncing sees it, and what is here no longer, in
// the order it is sent: what was written on pages first, since nothing else
// has it, and a book before the scores that are pages of it, which are not sent
// before the place has that. No score is read for it but the samples: a library
// is synced after nearly every edit.
async function listLocals(): Promise<Local[]> {
  const { entries, besides, gone } = await listEntries()
  const needed = new Set<string | undefined>(
    entries.flatMap(({ listed: { id, book, deleted } }) =>
      deleted === undefined ? [id, book] : [],
    ),
  )
  const ofKind = (kind: Beside['kind']) =>
    besides.filter(({ beside }) => beside.kind === kind)
  const locals = (kind: Beside['kind']) =>
    ofKind(kind).map((one) => localOfBeside(one, needed.has(one.beside.of)))
  const unsent = new Set(
    ofKind('book')
      .filter(({ noted }) => noted?.rev === undefined || noted.isAway)
      .map(({ beside }) => beside.of),
  )
  const scores = await Promise.all(
    entries.map(async ({ listed, noted }) => {
      const stored = mayBeSample(listed, noted)
        ? await loadScore(listed.id)
        : undefined
      const isGiven = stored !== undefined && isSample(stored.score)
      const local = localOf(listed, noted, isGiven)
      const { book, deleted } = listed
      const isHeld =
        book !== undefined && deleted === undefined && unsent.has(book)
      return { ...local, isHeld }
    }),
  )
  return [
    ...locals('marks'),
    ...locals('scan'),
    ...locals('book'),
    ...scores,
    ...gone.map(localGone),
  ]
}

// The library as syncing reads and writes it, each write only where the
// sync may still go on. `onForGood` is told of what another device deleted for
// good.
function libraryWhile(
  goOn: () => Promise<void>,
  stopped: AbortSignal,
  onForGood: () => void,
): LocalLibrary {
  const write: typeof writeEntry = async (id, change) => {
    await goOn()
    return writeEntry(id, (entry) => {
      stopped.throwIfAborted()
      return change(entry)
    })
  }
  const scores: Parameters<typeof withBesides>[0] = {
    list: listLocals,
    async read(seen) {
      const { id } = seen
      const stored =
        (await loadScore(id)) ?? (await loadSong(id)) ?? (await loadPiece(id))
      return readAsSeen(stored, seen)
    },
    async take(id, kept, rev, seen, as) {
      // Asked before the score is closed to editors, so that it is closed
      // for one write and no longer.
      await goOn()
      const began = Date.now()
      const put = () =>
        writeEntry(id, (entry) => {
          stopped.throwIfAborted()
          // By the clock, as a turn is: a tab the browser suspended just
          // here wakes after an editor has taken the score, and writes
          // nothing over what that editor read.
          if (Date.now() - began > REPLACING_LASTS) return undefined
          const left = taken(entry, id, kept, rev, seen, as)
          if (left?.noted?.isToBeCleared) onForGood()
          return left
        })
      const isPut = await withClosed(id, async (isClosed) =>
        isClosed ? put() : undefined,
      )
      if (isPut !== undefined) return isPut
      // It is open. A score that was deleted stays there until it is closed.
      if (!kept) return false
      return withEditorsAside(id, async (isClosed) => isClosed && put())
    },
    join: (seen, theirs, base, rev) =>
      write(seen.id, (entry) => joined(entry, seen, theirs, base, rev)),
    standOn: (seen, rev, isSent) =>
      write(seen.id, (entry) => stoodOn(entry, seen, rev, isSent)),
    noteSending: (seen, sending) =>
      write(seen.id, (entry) => sendingNoted(entry, seen, sending)),
    async noteWaiting(id, rev) {
      await write(id, (entry) => waitingNoted(entry, rev))
    },
    async add(id, kept) {
      await write(id, (entry) => added(entry, id, kept, newId()))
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
  return withBesides(scores, goOn, stopped)
}

// The place at `address`, asked only where the sync may still go on. What it
// says of the features being tried comes with what changed.
function placeWhile(
  address: string,
  place: Place,
  goOn: () => Promise<void>,
): Place {
  async function asked<T>(ask: () => Promise<T>): Promise<T> {
    await goOn()
    return ask()
  }
  return {
    async changes(since) {
      const listed = await asked(() => place.changes(since))
      noteFeatures(address, listed.features)
      return listed
    },
    read: (...read) => asked(() => place.read(...read)),
    write: (...written) => asked(() => place.write(...written)),
  }
}

// Says where syncing stands, in this tab and in the others.
function say(standing: Standing, says = wordsOf(standing)): void {
  setStanding(standing, says)
  const told: Told = { standing, says }
  tabs.postMessage(told)
}

async function sayHow(synced: Synced, kept: Kept): Promise<void> {
  const { refused } = synced
  const [wrongId] = synced.wrong
  // Says it of one score, by its title here where it has one.
  const sayOf = async (standing: Standing, id: string, title?: string) => {
    const scores = await listScores()
    const here = scores.find((one) => one.id === id)?.title
    say(standing, wordsFor(standing, here ?? title))
  }
  if (synced.copies > 0) say('copied')
  if (refused) {
    const { id, why } = refused
    const title = why instanceof DeviceError ? why.title : undefined
    await sayOf(standingOf(why), id, title)
  } else if (wrongId !== undefined) await sayOf('wrong', wrongId)
  else if (synced.newer.length > 0) say('newer')
  else if (synced.waiting > 0) say('behind')
  else if (synced.unsent > 0) say('asking')
  else if (synced.held > 0) say('pagesWait')
  else say(kept.hasPasskey ? 'noWords' : 'kept')
}

// Whether something answers at the place's address that the app can't read. A
// Worker whose day of requests is used up is answered for by Cloudflare, with a
// page that no app may read, and to an app that is as if the network were gone.
async function isAnsweredByAnother(): Promise<boolean> {
  const address = addressNow()
  if (address === undefined || !navigator.onLine) return false
  const isAnswered = (mode: RequestMode) =>
    fetch(`${address}/v1/place`, { mode }).then(
      () => true,
      () => false,
    )
  return (await isAnswered('no-cors')) && !(await isAnswered('cors'))
}

// Syncs once with the place this browser has, as storage has it now. With
// `isAsking` it sends nothing.
async function syncOnce(
  stop: AbortController,
  isAsking: boolean,
): Promise<void> {
  const stopped = stop.signal
  let isToClear = false
  try {
    const kept = await loadKept()
    if (!kept || stopped.aborted) return
    if (standingNow() === undefined) setStanding('asking', wordsOf('asking'))
    const isGoneOn = isSame(cutShort?.kept, kept)
    const found = (isGoneOn && cutShort?.found) || nothingFound()
    cutShort = undefined
    const goOn = goingOn(kept, found, stop)
    const { address, sealing } = kept
    const place = placeWhile(address, placeOf(address, kept, stopped), goOn)
    const library = libraryWhile(goOn, stopped, () => {
      isToClear = true
    })
    const note: NoteReached = async (reached) => {
      await goOn()
      await changeKept(address, reached)
    }
    const synced = await sync({
      place,
      library,
      sealing,
      reached: kept,
      note,
      found,
      refusals,
      unstored,
      isAsking,
      stopped,
    })
    await sayHow(synced, kept)
    // A change made here meanwhile has a sync due already, and one made
    // elsewhere has none.
    if (synced.unsent > 0 && timer === undefined) syncSoon(TRY_AGAIN)
    void carryOn()
  } catch (error) {
    // Stopped by leaving the place, or at the end of its turn: there is
    // nothing to say of it.
    if (stopped.aborted) return
    const standing = standingOf(error)
    // The next question of the minute finds out whether that is over.
    if (standing === 'waiting' && (await isAnsweredByAnother())) {
      return say('noAnswer')
    }
    say(standing)
    if (standing === 'waiting' || standing === 'down') syncSoon(TRY_AGAIN)
  } finally {
    if (isToClear) await clearForGood()
    tellSynced()
  }
}

// Clears what other devices deleted for good. Where that fails, the library
// clears it once it is next opened.
async function clearForGood(): Promise<void> {
  try {
    await clearDeleted()
  } catch (error) {
    console.error(error)
  }
}

// Sends the pages that wait to be, once the rest is in step, and then syncs what
// they are of. The pages that are wanted here are fetched then.
async function carryOn(): Promise<void> {
  try {
    const { carry } = await import('./carrying.ts')
    if (await carry()) void syncNow()
    const { bringWanted } = await import('../book/bringing.ts')
    await bringWanted()
  } catch (error) {
    // The next sync tries again.
    console.error(error)
  }
}

function start(isAsking: boolean): Promise<void> {
  const stop = new AbortController()
  stopping = stop
  lastBegan = Date.now()
  if (!isAsking) lastSent = lastBegan
  running = inTurn((taken) => {
    // Another tab took this one for gone: it syncs in this one's place.
    taken.addEventListener('abort', () => stop.abort())
    return syncOnce(stop, isAsking)
  }).finally(() => {
    running = undefined
    if (isAskedAgain) {
      isAskedAgain = false
      void syncNow()
    }
  })
  return running
}

// Syncs now, or once more after the sync that is under way.
export function syncNow(): Promise<void> {
  window.clearTimeout(timer)
  timer = undefined
  if (running) {
    isAskedAgain = true
    return running
  }
  return start(false)
}

// Asks the place what another device changed, for no more requests than
// that takes: a sync that is under way will do, and what is unsent is sent
// when it is due.
export function askPlace(): Promise<void> {
  return running ?? start(true)
}

// Asks the place once the sync under way is over: that one may have come to an
// open score before its editor could let go of it.
export async function askAfterwards(): Promise<void> {
  await running
  await askPlace()
}

// Syncs now for a person who asked for it, and waits until all of it is done.
// One that was under way may have asked the place before that, so another
// follows it.
export async function syncThrough(): Promise<void> {
  await startSyncing()
  while (running) await running
}

// Syncs now, with what waited since there was no room for it too.
export function syncIntoRoom(): Promise<void> {
  refusals.endWaits()
  return syncNow()
}

export function syncSoon(after = AFTER_A_CHANGE): void {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => void syncNow(), after)
}

// Syncs a few seconds after a change here, or, for as long as a score is open
// and the last sync is less than a while ago, looks again after as long.
function syncAfterChange(): void {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    const isTooSoon = Date.now() - lastSent < WHILE_WRITING
    if (isTooSoon && isAnyHeld()) syncAfterChange()
    else void syncNow()
  }, AFTER_A_CHANGE)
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
    const isInView = () => document.visibilityState === 'visible'
    // A page that is put away may never run again, so what is unsent then is
    // not left for later, nor is what its last save stores.
    onLibraryChange(() => (isInView() ? syncAfterChange() : void syncNow()))
    window.addEventListener('online', () => void syncNow())
    document.addEventListener('visibilitychange', () => {
      if (isInView() || timer !== undefined) void syncNow()
    })
    window.addEventListener('focus', () => {
      if (Date.now() - lastBegan > ASK_ON_FOCUS_AFTER) void askPlace()
    })
    window.setInterval(() => {
      if (hasPlace() && isInView()) void askPlace()
    }, ASK_EVERY)
    tabs.addEventListener('message', ({ data }: MessageEvent<Told>) => {
      if ('stop' in data) return stopping.abort()
      if ('aside' in data) return askAside(data.aside)
      setStanding(data.standing, data.says)
      tellSynced()
    })
  }
  await syncNow()
}

// Whether this device has something of its owner's that syncing would send: more
// than the samples as they were given.
export async function hasOwnScores(): Promise<boolean> {
  const locals = await listLocals()
  return locals.some(({ isChanged, isDeleted }) => isChanged && !isDeleted)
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
// syncing with it. A new person brings an invite code and is made known
// there first, so that a refused code says so before the place is taken,
// and so that the words bring the person back on another device before any
// score is sent. What an earlier place left on the scores is dropped, so
// each is met anew.
export async function joinPlace(
  address: string,
  secret: Uint8Array<ArrayBuffer>,
  invite?: string,
): Promise<void> {
  const identity = await identityOf(secret)
  if (invite !== undefined) await placeOf(address, identity).makeKnown(invite)
  await inTurn(async () => {
    refusals.clear()
    unstored.clear()
    await forgetNoted()
    const reached = { since: 0, store: undefined }
    await saveKept({ address, secret, ...identity, ...reached })
    choosePlace(address)
  })
  void startSyncing()
}

// Keeps the secret of the person this browser already syncs as, once they
// have typed their words: an earlier Gakufu kept none, and took a passkey in
// their stead. Syncing then says again how it stands.
export async function keepSecret(
  address: string,
  secret: Uint8Array<ArrayBuffer>,
): Promise<void> {
  await changeKept(address, { secret, hasPasskey: false })
  tellSynced()
  void syncNow()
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
