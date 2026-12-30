// A whole song in the fragment of a web address, as a score is in one: how, and
// what may go wrong with it, is in `packages/core/src/link.ts`.

import { fileToLink, fromLink } from '@gakufu/core/link'
import { NewerSongError, songFromFile, songToFile } from './file.ts'
import type { Song } from './song.ts'

// The id is in the link beside the file.
export function songToLink(song: Song, page: string): string {
  return fileToLink('song', song.id, songToFile({ ...song, id: '' }), page)
}

export function songFromLink(fragment: string): Song {
  return fromLink(
    'song',
    fragment,
    songFromFile,
    (error) => error instanceof NewerSongError,
  )
}
