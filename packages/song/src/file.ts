// A song as a file of its own: everything Gakufu keeps of it, for backing it up
// and for moving it from one browser to another. ChordPro is for other
// programs; this is for Gakufu.

import { isObject, isWithin } from '@gakufu/core/chordText'
import { checkedSong } from './checked.ts'
import { SONG_VERSION, SongError, versionFor, type Song } from './song.ts'

// Thrown when a file is whole but this Gakufu is too old for it.
export class NewerSongError extends SongError {}

// The largest file opened, in bytes. A long song's is well under 100 KB.
export const LARGEST_SONG_FILE = 5 * 1024 * 1024

// Another than a score's, so that each is told from the other.
const FORMAT = 'gakufu-song'

const OLDEST_VERSION = 1

// A file says the version that its song needs, whatever version the song was
// stored in.
export function songToFile(song: Song): string {
  return JSON.stringify({
    format: FORMAT,
    song: { ...song, schemaVersion: versionFor(song) },
  })
}

function contentOf(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new SongError('This is not a Gakufu song.', { cause: error })
  }
}

// The song in a file, under a new id, so that opening a copy never replaces the
// song it was copied from.
export function songFromFile(text: string, id: string): Song {
  if (text.length > LARGEST_SONG_FILE) {
    throw new SongError('This file is too large to be a song’s.')
  }
  const file = contentOf(text)
  if (!isObject(file) || file.format !== FORMAT || !isObject(file.song)) {
    throw new SongError('This is not a Gakufu song.')
  }
  const { schemaVersion } = file.song
  if (typeof schemaVersion === 'number' && schemaVersion > SONG_VERSION) {
    throw new NewerSongError(
      'This song was saved by a newer Gakufu than this one can open.',
    )
  }
  if (!isWithin(schemaVersion, OLDEST_VERSION, SONG_VERSION)) {
    throw new SongError('This Gakufu song is damaged.')
  }
  return checkedSong(file.song, id)
}
