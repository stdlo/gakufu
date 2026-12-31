// What a place keeps for a person, a score, a song, or something of a book's
// pages, as the text that is sealed: when its owner last changed it, on a line
// of its own, and then its file.

import {
  joinCompared,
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
import { isRecord, PlaceLies } from './client.ts'

export type Content = { score: Score } | { song: Song }

// Something of pages kept as pictures. `kind` says what it is, and the rest is
// the app's own.
export type OfPages = { kind: string } & Record<string, unknown>

// Whatever syncs.
export type AnyContent = Content | { pages: OfPages }

// What a place keeps of one thing: what it is, and when its owner last changed
// it.
export type KeptContent = AnyContent & { updated: number }

// Thrown for what is whole but was sealed by a newer Gakufu than this one can
// open.
export class NewerContent extends Error {}

// What is no score goes inside what every Gakufu that syncs takes for a score
// from a newer one. One from before songs or pages were synced then leaves them
// as they are, and says that they need a newer Gakufu. Of any other file it
// would say that the place lied.
const NO_SCORE = '{"format":"gakufu","score":{"schemaVersion":1000000},'
const BEFORE_SONG = `${NO_SCORE}"song":`
const BEFORE_PAGES = `${NO_SCORE}"pages":`
const AFTER = '}'

// How what is of pages is written. A Gakufu that writes it in another way that
// this one can't read counts it up.
const PAGES_VERSION = 1

// A value as JSON with the fields of each record in one order. What is of pages
// is written so, since it is compared by its text, and a device that read it
// has its fields in another order than the one that made it.
function inOneOrder(value: unknown): string {
  return JSON.stringify(value, (_, one: unknown) =>
    isRecord(one) && !Array.isArray(one)
      ? Object.fromEntries(
          Object.entries(one).toSorted(([a], [b]) => (a < b ? -1 : 1)),
        )
      : one,
  )
}

// Whether two values say the same, whichever device made them.
export function isAlike(one: unknown, other: unknown): boolean {
  return inOneOrder(one) === inOneOrder(other)
}

function fileOf(content: AnyContent): string {
  if ('pages' in content) {
    const file = inOneOrder({ version: PAGES_VERSION, ...content.pages })
    return BEFORE_PAGES + file + AFTER
  }
  return 'song' in content
    ? BEFORE_SONG + songToFile(content.song) + AFTER
    : scoreToFile(content.score)
}

function pagesFromFile(file: string): OfPages {
  let read: unknown
  try {
    read = JSON.parse(file)
  } catch (error) {
    throw new PlaceLies('What was sealed is not of pages', { cause: error })
  }
  if (!isRecord(read) || typeof read.version !== 'number') {
    throw new PlaceLies('What was sealed is not of pages')
  }
  const { version, kind, ...rest } = read
  if (version > PAGES_VERSION || typeof kind !== 'string') {
    throw new NewerContent('A newer Gakufu wrote these pages')
  }
  return { ...rest, kind }
}

function contentOf(file: string, id: string): AnyContent {
  const inside = (before: string) => file.slice(before.length, -AFTER.length)
  try {
    if (file.startsWith(BEFORE_PAGES)) {
      return { pages: pagesFromFile(inside(BEFORE_PAGES)) }
    }
    return file.startsWith(BEFORE_SONG)
      ? { song: songFromFile(inside(BEFORE_SONG), id) }
      : { score: scoreFromFile(file, id) }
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
export function written(content: AnyContent, id: string): string {
  return fileOf(contentOf(fileOf(content), id))
}

// A score that two devices changed since `base`, if that is known, made one where
// they did not both change its music: with the measures ticked on either.
export function tickedTogether(
  ours: AnyContent,
  theirs: AnyContent,
  base: AnyContent | undefined,
): { score: Score } | undefined {
  if (!('score' in ours) || !('score' in theirs)) return undefined
  const before = base && 'score' in base ? base.score : undefined
  const score = joinCompared(ours.score, theirs.score, before)
  return score && { score }
}

// Whether two are the same music, whatever is left of how each was made.
export function isSameContent(one: Content, other: Content): boolean {
  return written(one, '') === written(other, '')
}

// What another device changed while this one did, under a title that says so.
export function fromAnotherDevice(
  content: Content & { updated: number },
): Content & { updated: number } {
  const titled = <Titled extends { title: string }>(one: Titled): Titled => ({
    ...one,
    title: textThatFits('title', `${one.title} (from another device)`),
  })
  return 'song' in content
    ? { ...content, song: titled(content.song) }
    : { ...content, score: titled(content.score) }
}
