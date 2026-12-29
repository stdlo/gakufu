// The soundfonts the user has imported: opening one, keeping it, and bringing
// what a score plays from it. This and what it reads soundfonts with is fetched
// when it is first wanted, since most visits never want it.

import type { ImportedSound } from '@gakufu/core'
import { isImported, type Sounded } from '@gakufu/playback'
import { bringLayers, forgetFont, type Wanted } from '@gakufu/playback/imported'
import {
  openSoundfont,
  SoundfontError,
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
  opened.delete(id)
  forgetFont(id)
}

type Imported = { sound: ImportedSound; notes: Sounded[] }

// The notes in imported sounds, by their sound.
function bySound(notes: Sounded[]): Imported[] {
  const sounds = new Map<string, Imported>()
  for (const note of notes) {
    const { sound } = note
    if (sound === undefined || !isImported(sound)) continue
    const name = `${sound.font}/${sound.bank}/${sound.program}`
    const found = sounds.get(name) ?? { sound, notes: [] }
    found.notes.push(note)
    sounds.set(name, found)
  }
  return [...sounds.values()]
}

// Reads what these notes are played from, and says why where some can't be.
export async function bring(notes: Sounded[]): Promise<string | undefined> {
  const wanted: Wanted[] = []
  let refusal: string | undefined
  for (const { sound, notes: played } of bySound(notes)) {
    const font = await openKept(sound.font)
    if (font) wanted.push({ sound, font, notes: played })
    else refusal = MISSING
  }
  try {
    await bringLayers(wanted)
  } catch (error) {
    if (!(error instanceof SoundfontError)) throw error
    refusal = error.message
  }
  return refusal
}
