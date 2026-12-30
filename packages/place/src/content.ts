// What a place keeps for a person, a score or a song, as the text that is
// sealed: when its owner last changed it, on a line of its own, and then its
// file.

import {
  NewerFileError,
  ScoreFileError,
  scoreFromFile,
  scoreToFile,
  textThatFits,
  type Score,
} from '@gakufu/core'
import {
  NewerSongError,
  SongError,
  songFromFile,
  songToFile,
  type Song,
} from '@gakufu/song'
import { PlaceLies } from './client.ts'

export type Content = { score: Score } | { song: Song }

// A score or a song as a place keeps it: what it is, and when its owner last
// changed it.
export type KeptContent = Content & { updated: number }

// Thrown for what is whole but was sealed by a newer Gakufu than this one can
// open.
export class NewerContent extends Error {}

// A song's file goes inside what every Gakufu that syncs takes for a score from
// a newer one. One from before songs were synced then leaves the song as it is,
// and says that it needs a newer Gakufu. Of any other file it would say that the
// place lied.
const BEFORE_SONG =
  '{"format":"gakufu","score":{"schemaVersion":1000000},"song":'
const AFTER_SONG = '}'

function fileOf(content: Content): string {
  return 'song' in content
    ? BEFORE_SONG + songToFile(content.song) + AFTER_SONG
    : scoreToFile(content.score)
}

function contentOf(file: string, id: string): Content {
  try {
    if (!file.startsWith(BEFORE_SONG)) return { score: scoreFromFile(file, id) }
    const song = file.slice(BEFORE_SONG.length, -AFTER_SONG.length)
    return { song: songFromFile(song, id) }
  } catch (error) {
    if (error instanceof NewerFileError || error instanceof NewerSongError) {
      throw new NewerContent(error.message, { cause: error })
    }
    if (error instanceof ScoreFileError || error instanceof SongError) {
      throw new PlaceLies(error.message, { cause: error })
    }
    throw error
  }
}

export function sealedText({ updated, ...content }: KeptContent): string {
  return `${updated}\n${fileOf(content)}`
}

export function keptOf(text: string, id: string): KeptContent {
  const lineEnd = text.indexOf('\n')
  const updated = Number(text.slice(0, Math.max(lineEnd, 0)))
  if (lineEnd < 1 || !Number.isSafeInteger(updated)) {
    throw new PlaceLies('What was sealed is not a score or a song')
  }
  return { updated, ...contentOf(text.slice(lineEnd + 1), id) }
}

// The same with nothing left of how it was made, so that two of the same music
// are the same text.
export function written(content: Content, id: string): string {
  return fileOf(contentOf(fileOf(content), id))
}

// What another device changed while this one did, under a title that says so.
export function fromAnotherDevice(content: KeptContent): KeptContent {
  const titled = <Titled extends { title: string }>(one: Titled): Titled => ({
    ...one,
    title: textThatFits('title', `${one.title} (from another device)`),
  })
  return 'song' in content
    ? { ...content, song: titled(content.song) }
    : { ...content, score: titled(content.score) }
}
