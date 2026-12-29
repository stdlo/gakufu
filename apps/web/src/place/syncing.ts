// Keeps the library and the place in step, by itself: when the app opens,
// a few seconds after a change, when the network is back, and when a score
// is closed. Editing never waits for it, and a place that is down or
// refuses changes nothing in the library.

import {
  NewerFileError,
  sampleScores,
  ScoreFileError,
  scoreToFile,
} from '@gakufu/core'
import {
  identityOf,
  PlaceError,
  PlaceLies,
  placeOf,
  sync,
  type Local,
  type LocalLibrary,
} from '@gakufu/place'
import { listScores, onLibraryChange, writeStored, type Stored } from '../db.ts'
import {
  choosePlace,
  isOpenScore,
  setStanding,
  tellSynced,
  type Standing,
} from '../place.ts'
import { clearKept, loadKept, saveKept, type Kept } from './identity.ts'

// A place is written to a few seconds after the last change, not at every
// one: a free place takes only so many writes a day.
const AFTER_A_CHANGE = 3000
// How long until a place that was not reached is tried again.
const TRY_AGAIN = 30_000

let kept: Kept | undefined
let isStarted = false
let running: Promise<void> | undefined
let isAskedAgain = false
let timer: number | undefined

let samples: string[] | undefined

// Whether a score is a sample as it was given, which is nobody's own.
function isSample(stored: Stored): boolean {
  samples ??= sampleScores().map(scoreToFile)
  return samples.includes(scoreToFile(stored.score))
}

function localOf(stored: Stored): Local {
  const { id, score, rev, updated } = stored
  const isDeleted = stored.deleted !== undefined
  return {
    id,
    score,
    isDeleted,
    rev,
    // A score no place has kept is to be sent, unless it is deleted or a
    // sample.
    isChanged:
      stored.changed === true ||
      (rev === undefined && !isDeleted && !isSample(stored)),
    updated,
  }
}

const library: LocalLibrary = {
  list: async () => (await listScores()).map(localOf),
  isOpen: isOpenScore,
  take: (id, score, rev, seen) =>
    writeStored(id, (stored) => {
      // A score opened since syncing looked is left for the next time.
      if (isOpenScore(id) || stored?.updated !== seen?.updated) {
        return undefined
      }
      if (score) {
        return { id, title: score.title, updated: Date.now(), score, rev }
      }
      return (
        stored && {
          ...stored,
          deleted: stored.deleted ?? Date.now(),
          rev,
          changed: false,
        }
      )
    }),
  standOn: (seen, rev, isSent) =>
    writeStored(
      seen.id,
      (stored) =>
        stored && {
          ...stored,
          rev,
          changed: !isSent || stored.updated !== seen.updated,
        },
    ),
  async add(score) {
    await writeStored(score.id, (stored) =>
      stored
        ? undefined
        : { id: score.id, title: score.title, updated: Date.now(), score },
    )
  },
}

function standingOf(error: unknown): Standing {
  if (error instanceof NewerFileError) return 'newer'
  // What opened with the person's key and is no score is a wrong answer too.
  if (error instanceof PlaceLies || error instanceof ScoreFileError) {
    return 'wrong'
  }
  if (error instanceof PlaceError) {
    return error.status === undefined ? 'waiting' : 'refused'
  }
  throw error
}

async function syncOnce(using: Kept): Promise<void> {
  try {
    const synced = await sync(
      placeOf(using.address, using),
      library,
      using.sealing,
      using.since,
    )
    // The place may have been left while this ran.
    if (kept !== using) return
    kept = { ...using, since: synced.since }
    await saveKept(kept)
    setStanding(synced.refused ?? (synced.copies > 0 ? 'copied' : 'kept'))
  } catch (error) {
    const standing = standingOf(error)
    setStanding(standing)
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
  if (!kept) return Promise.resolve()
  running = syncOnce(kept).finally(() => {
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
  kept = await loadKept()
  if (!kept) {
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
  }
  await syncNow()
}

export function keptNow(): Kept | undefined {
  return kept
}

// Unties every score from the place's revisions: none is in step with any
// place any longer.
async function forgetRevisions(): Promise<void> {
  for (const { id } of await listScores()) {
    await writeStored(
      id,
      (stored) => stored && { ...stored, rev: undefined, changed: undefined },
    )
  }
}

// Takes a place as this browser's, as the person the secret is, and syncs
// with it for the first time. What an earlier place left on the scores is
// dropped first, so each is met anew.
export async function joinPlace(
  place: { address: string; name: string },
  secret: Uint8Array<ArrayBuffer>,
  hasPasskey: boolean,
): Promise<void> {
  const identity = await identityOf(secret)
  await forgetRevisions()
  await saveKept({ ...place, ...identity, since: 0, hasPasskey })
  choosePlace(place.address)
  await startSyncing()
}

// Notes that a passkey made on this device now holds the secret.
export async function notePasskey(): Promise<void> {
  if (!kept) return
  kept = { ...kept, hasPasskey: true }
  await saveKept(kept)
}

// Stops syncing. Every score stays in the library, and at the place, and
// none is tied to the place any longer.
export async function leavePlace(): Promise<void> {
  kept = undefined
  window.clearTimeout(timer)
  await clearKept()
  await forgetRevisions()
  choosePlace(undefined)
  tellSynced()
}
