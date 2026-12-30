import { TabError } from '@gakufu/core/chordText'
import { SongError } from './song.ts'

// What a reader gives, with core's refusal of a text as a song's own.
export function orSongError<T>(read: () => T): T {
  try {
    return read()
  } catch (error) {
    if (!(error instanceof TabError)) throw error
    throw new SongError(error.message, { cause: error })
  }
}
