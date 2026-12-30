// The song that is open: how it is changed, who is told of it, how it is saved
// as it changes, and how another device's change to it takes its place. A song
// from a link is held in the same way and saved nowhere.

import type { Song } from '@gakufu/song'
import { keepInStep } from '../newer.ts'
import type { Held } from '../place.ts'
import { storedSong, type StoredSong } from '../stored.ts'
import { opened, withTextOpen, type SongEditing } from './editing.ts'
import { saveSongCopy } from './songFiles.ts'
import { loadSong } from './songs.ts'

export type OpenSong = {
  now: () => SongEditing
  onChange: (listener: () => void) => () => void
  // Changes it, or says why nothing changes it now.
  change: (how: (editing: SongEditing) => SongEditing) => string | undefined
}

function begin(song: Song) {
  let editing = opened(song)
  let heldBy: string | undefined
  const listeners = new Set<() => void>()
  function show(next: SongEditing): void {
    if (next === editing) return
    editing = next
    for (const listener of listeners) listener()
  }
  const open: OpenSong = {
    now: () => editing,
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    change(how) {
      if (heldBy === undefined) show(how(editing))
      return heldBy
    },
  }
  return {
    open,
    show,
    hold: (why: string | undefined) => {
      heldBy = why
    },
  }
}

// Opens a song of the library, saved as it changes until `closing` is aborted.
// `onClosed` is then given its last save, which resolves when it has settled.
// `held` is the hold that keeps syncing from replacing the song.
export function openStoredSong(
  { id, song }: StoredSong,
  held: Held,
  closing: AbortSignal,
  onClosed: (lastSave: Promise<void>) => void,
): OpenSong {
  const { open, show, hold } = begin(song)
  // A song with no words yet is opened to be typed.
  if (song.sections.length === 0) open.change(withTextOpen)
  const stopSaving = keepInStep<Song, StoredSong>(id, held, {
    now: () => open.now().song,
    onChange: open.onChange,
    toRecord: storedSong,
    saveCopy: saveSongCopy,
    isBusy: () => open.now().text !== undefined,
    hold,
    read: loadSong,
    // There is nothing to undo: what was undone here would take the other
    // device's change back with it, on every device.
    bringIn: (stored) => show(opened(stored.song)),
  })
  closing.addEventListener('abort', () => onClosed(stopSaving()))
  return open
}

export function openLinkedSong(song: Song): OpenSong {
  return begin(song).open
}
