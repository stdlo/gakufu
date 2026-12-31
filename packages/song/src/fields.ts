// A song with nothing in it, and the fields of one besides its sections.

import { checkedSong } from './checked.ts'
import { areSame } from './same.ts'
import { versionFor, type Song } from './song.ts'

export function newSong(id: string): Song {
  return { id, schemaVersion: versionFor({}), title: '', sections: [] }
}

// What may be set by itself. A capo is not among them, for it moves the names
// of the chords or the key: `withCapo` sets it. The sections are changed as text.
type Field =
  | 'artist'
  | 'key'
  | 'time'
  | 'tempo'
  | 'duration'
  | 'tuning'
  | 'strums'
  | 'shapes'

// The fields to set. One given as undefined is taken away.
export type SongFields = Partial<Pick<Song, 'title'>> & {
  [Name in Field]?: Song[Name] | undefined
}

// A song with some of its fields set, or a `SongError` for a value that no file
// could hold. The key is what the song says of itself, and moves no chord:
// `transposeSong` does.
export function withFields(song: Song, fields: SongFields): Song {
  const { unmoved, ...changed } = checkedSong({ ...song, ...fields }, song.id)
  // In another key or tuning, how it was written before it moved says nothing.
  const isSameKey =
    areSame(changed.key, song.key) && areSame(changed.tuning, song.tuning)
  return { ...changed, ...(unmoved && isSameKey && { unmoved }) }
}
