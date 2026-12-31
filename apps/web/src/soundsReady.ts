// Having the sounds of what is open ready by the time they are played: made
// ready ahead where their recordings are on the device, and waited for, though
// not for long, when they are played before that.

import type { Sound } from '@gakufu/core'
import {
  areFetched,
  areReady,
  fetchSounds,
  isImported,
  isSampled,
  keepLayers,
  keepSamples,
  notReady,
  sampleFilesOf,
  soundName,
  whenIdle,
  type Sounded,
} from '@gakufu/playback'
import { SoundfontError } from '@gakufu/soundfont/error'
import { loadSoundfonts, NotFetched } from './lazy.ts'
import type { Refusal } from './soundfonts.ts'
import {
  loadingNotice,
  notReadyNotice,
  standsInNotice,
  type AnySound,
} from './sounds.ts'

// Some sounds, and the notes to be played in them, by which it is known what an
// imported one needs of its soundfont.
export type Wanted = {
  sounds: AnySound[]
  notes: Sounded[] | Promise<Sounded[]>
}

// The sounds whose recordings are kept in memory. Those of any other are let
// go of.
let kept: AnySound[] = []
let lettingGo: ReturnType<typeof setTimeout> | undefined

function theAppsOwn(sounds: AnySound[]): Sound[] {
  return sounds.filter((sound): sound is Sound => !isImported(sound))
}

export function keepOnly(sounds: AnySound[]): void {
  clearTimeout(lettingGo)
  kept = sounds
  keepSamples(new Set(theAppsOwn(kept)))
  keepLayers(kept.filter(isImported))
}

export function keepToo(sounds: AnySound[]): void {
  kept = [...new Set([...kept, ...sounds])]
}

// How long after a score or a song is closed its sounds are kept, for the next
// one opened: the grand piano takes 41 MB, which a phone may want for a page.
const KEPT_AFTER_MILLISECONDS = 60_000

// Lets go of every sound in a while, unless something else is opened before.
export function letGoSoon(): void {
  ahead = undefined
  clearTimeout(lettingGo)
  lettingGo = setTimeout(() => keepOnly([]), KEPT_AFTER_MILLISECONDS)
}

// Why a soundfont can't be read. Any other error is a fault of ours.
export function refusalOf(error: unknown): Refusal {
  if (error instanceof SoundfontError || error instanceof NotFetched) {
    return { why: error.message }
  }
  throw error
}

// Reads what notes in imported sounds are played from, and says why where some
// can't be.
async function bringImported(
  notes: Wanted['notes'],
  isAhead: boolean,
): Promise<Refusal | undefined> {
  try {
    const { bring: read } = await loadSoundfonts()
    const refusal = await read(await notes, isAhead)
    // A sound that nothing wants any more may have been read meanwhile.
    keepLayers(kept.filter(isImported))
    return refusal
  } catch (error) {
    return refusalOf(error)
  }
}

// What could not be brought: the app's own sounds whose recordings did not
// come, and why an imported one can't be played.
export type Missing = { unfetched: Sound[]; refusal: Refusal | undefined }

// Brings the recordings of these sounds, of an imported one those that the
// notes need. What is not among the sounds kept is let go of again.
export async function bring({ sounds, notes }: Wanted): Promise<Missing> {
  const [unfetched, refusal] = await Promise.all([
    fetchSounds(theAppsOwn(sounds)),
    sounds.some(isImported) ? bringImported(notes, false) : undefined,
  ])
  return { unfetched, refusal }
}

// Whether every recording of a sound is kept in the browser, by the service
// worker, so that nothing has to be fetched for it. Over plain HTTP a browser
// keeps none.
async function isOnDevice(sound: Sound): Promise<boolean> {
  if (!isSampled(sound) || areFetched([sound])) return true
  if (!('caches' in window)) return false
  const found = await Promise.all(
    sampleFilesOf(sound).files.map(({ address }) => caches.match(address)),
  )
  return found.every((file) => file !== undefined)
}

// The last getting ready ahead, which another one takes the place of.
let ahead: object | undefined

// Gets the sounds of what is open ready while the page has nothing else to do,
// those that are on the device, and lets go of any other. `notes` is asked only
// where a sound is imported. What can't be brought is said once it is played.
export async function readyAhead(
  sounds: AnySound[],
  notes: () => Sounded[] = () => [],
): Promise<void> {
  const mine = {}
  ahead = mine
  keepOnly(sounds)
  const own = theAppsOwn(sounds)
  const areHere = await Promise.all(own.map(isOnDevice))
  if (ahead !== mine) return
  void fetchSounds(
    own.filter((_, index) => areHere[index]),
    true,
  )
  if (!sounds.some(isImported)) return
  await whenIdle()
  if (ahead === mine) await bringImported(notes(), true)
}

// How often it is said how much of a sound has come.
const TOLD_EVERY_MILLISECONDS = 250

// Says that sounds are loading, and how much of them has come where they have
// to be fetched, until the signal is aborted.
export function tellLoading(
  sounds: Sound[],
  say: (notice: string) => void,
  signal: AbortSignal,
): void {
  const tell = () => say(loadingNotice(sounds))
  tell()
  const telling = setInterval(tell, TOLD_EVERY_MILLISECONDS)
  signal.addEventListener('abort', () => clearInterval(telling))
}

// How long sounds are waited for once they are to be played: those on the
// device, which a slow phone may take so long to get ready, and those that have
// to be fetched first.
const HERE_MILLISECONDS = 2000
const FETCHED_MILLISECONDS = 5000

// The names of the sounds that were waited for as long as that and are still
// on their way.
const late = new Set<string>()

// Whether notes need no waiting for: their sounds are ready, or so late that
// the app's own stands in for them until they are.
export function needNoWait(notes: Sounded[]): boolean {
  return [...notReady(notes)].every((name) => late.has(name))
}

// Waits until notes can be played in their sounds, or until that takes too long
// or can't be. Settles with what is to be said then, which is nothing where all
// are ready: whatever is not is played in the app's own sound. Meanwhile it says
// how much has come of what has to be fetched, where that is to be said. It ends
// at once when the signal is aborted.
export async function waitFor(
  { sounds, notes }: { sounds: AnySound[]; notes: Sounded[] },
  say?: (notice: string) => void,
  signal?: AbortSignal,
): Promise<string | undefined> {
  const over = new AbortController()
  const until = AbortSignal.any(signal ? [over.signal, signal] : [over.signal])
  const tooLong = Promise.withResolvers<undefined>()
  until.addEventListener('abort', () => tooLong.resolve(undefined))
  const from = performance.now()
  // A fault of ours is told as one, and keeps nobody from the app's own sound.
  const coming = bring({ sounds, notes }).catch(reportError)
  const unready = theAppsOwn(sounds).filter((sound) => !areFetched([sound]))
  const areHere = await Promise.all(unready.map(isOnDevice))
  const isAllHere = areHere.every(Boolean)
  if (say && !isAllHere && !until.aborted) tellLoading(unready, say, until)
  const limit = isAllHere ? HERE_MILLISECONDS : FETCHED_MILLISECONDS
  const timer = setTimeout(
    () => tooLong.resolve(undefined),
    from + limit - performance.now(),
  )
  const missing = await Promise.race([coming, tooLong.promise])
  clearTimeout(timer)
  over.abort()
  if (missing) {
    const { unfetched, refusal } = missing
    return unfetched.length > 0 ? standsInNotice(unfetched) : refusal?.why
  }
  if (signal?.aborted || areReady(notes)) return undefined
  const names = notReady(notes)
  for (const name of names) late.add(name)
  void coming.finally(() => {
    for (const name of names) late.delete(name)
  })
  return notReadyNotice(sounds.filter((sound) => names.has(soundName(sound))))
}
