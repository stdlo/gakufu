// The soundfonts the user has imported: opening one, keeping it, and bringing
// what a score plays from it. This and what it reads soundfonts with is fetched
// when it is first wanted, since most visits never want it.

import type { ImportedSound } from '@gakufu/core'
import { isImported, type Sounded } from '@gakufu/playback'
import {
  bringLayers,
  forgetFont,
  nameOf,
  Pace,
  type Wanted,
} from '@gakufu/playback/imported'
import {
  layersOfSound,
  openSoundfont,
  SoundfontError,
  type Range,
  type Soundfont,
} from '@gakufu/soundfont'
import { deleteSoundfont, loadSoundfont, saveSoundfont } from './db.ts'
import { sizeOf } from './sizeOf.ts'

const MISSING = 'An imported sound isn’t here. The app’s own plays.'
const NOT_KEPT = 'The browser kept no copy. Is this a private window?'

// Those opened since the page was, kept in the browser or not.
const opened = new Map<string, Soundfont>()

// Opens a file the user chose.
export async function openFile(file: File): Promise<Soundfont> {
  const font = await openSoundfont(file)
  opened.set(font.id, font)
  return font
}

// A soundfont by its id, or nothing when it is not here.
export async function openKept(id: string): Promise<Soundfont | undefined> {
  const there = opened.get(id)
  if (there) return there
  const kept = await loadSoundfont(id)
  return kept && openFile(kept.file)
}

// Refuses a file the browser says it has no room for. A browser says it over
// HTTPS or on localhost only.
async function checkRoom({ size }: Blob): Promise<void> {
  if (!('storage' in navigator)) return
  const { quota, usage = 0 } = await navigator.storage.estimate()
  if (quota === undefined || size <= quota - usage) return
  const left = sizeOf(Math.max(0, quota - usage))
  throw new SoundfontError(
    `No room for ${sizeOf(size)}: this browser has ${left} left.`,
  )
}

// Keeps a soundfont's file in the browser, for use with no network.
export async function keep({ id, name, file }: Soundfont): Promise<void> {
  await checkRoom(file)
  try {
    await saveSoundfont({ id, name, file })
  } catch (error) {
    throw new SoundfontError(NOT_KEPT, { cause: error })
  }
  // From here on it is read from the browser's own copy, since the file it
  // came from can be moved or deleted.
  opened.delete(id)
}

// Takes a soundfont out of the browser. The scores that name it keep its name,
// and play in it again once the same file is imported.
export async function remove(id: string): Promise<void> {
  await deleteSoundfont(id)
  const letGo = () => {
    opened.delete(id)
    forgetFont(id)
  }
  letGo()
  // What was being read of it meanwhile, ahead of when it is played, is let go
  // of too.
  hurry()
  await Promise.allSettled(bringing.keys())
  letGo()
}

type Imported = { sound: ImportedSound; notes: Sounded[] }

// The notes in imported sounds, by their sound.
function bySound(notes: Sounded[]): Imported[] {
  const sounds = new Map<string, Imported>()
  for (const note of notes) {
    const { sound } = note
    if (sound === undefined || !isImported(sound)) continue
    const name = nameOf(sound)
    const found = sounds.get(name) ?? { sound, notes: [] }
    found.notes.push(note)
    sounds.set(name, found)
  }
  return [...sounds.values()]
}

// The lowest key of a sound and the highest, or nothing when it is not here.
export async function keysOf(sound: ImportedSound): Promise<Range | undefined> {
  const font = await openKept(sound.font)
  const keys = font && layersOfSound(font, sound)?.map((layer) => layer.keys)
  if (!keys || keys.length === 0) return undefined
  return {
    from: Math.min(...keys.map(({ from }) => from)),
    to: Math.max(...keys.map(({ to }) => to)),
  }
}

// Why notes can't be played in their sounds. The app's own plays in place of
// one that is not here.
export type Refusal = { why: string; isMissing?: true }

// The readings that are not over, each with its pace.
const bringing = new Map<Promise<Refusal | undefined>, Pace>()

function hurry(): void {
  for (const pace of bringing.values()) pace.hurry()
}

// Reads what these notes are played from, and says why where some can't be.
// Ahead of when they are played, that is done while the page is idle, until
// something is wanted at once.
export function bring(
  notes: Sounded[],
  isAhead: boolean,
): Promise<Refusal | undefined> {
  if (!isAhead) hurry()
  const pace = new Pace(isAhead)
  const reading = read(notes, pace)
  bringing.set(reading, pace)
  return reading.finally(() => bringing.delete(reading))
}

async function read(
  notes: Sounded[],
  pace: Pace,
): Promise<Refusal | undefined> {
  const wanted: Wanted[] = []
  let refusal: Refusal | undefined
  for (const { sound, notes: played } of bySound(notes)) {
    const font = await openKept(sound.font)
    if (font) wanted.push({ sound, font, notes: played })
    else refusal = { why: MISSING, isMissing: true }
  }
  try {
    await bringLayers(wanted, pace)
  } catch (error) {
    if (!(error instanceof SoundfontError)) throw error
    refusal = { why: error.message }
  }
  return refusal
}
