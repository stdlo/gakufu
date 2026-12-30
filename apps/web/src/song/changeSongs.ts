// Makes the songs of the library and stores what is changed in them.

import { textThatFits, type SentSheet } from '@gakufu/core'
import {
  chordsOf,
  newSong,
  readSentSheet,
  withFields,
  type Song,
  type Told,
} from '@gakufu/song'
import { newId, saveRecord } from '../db.ts'
import { storedSong } from '../stored.ts'

// Stores a song over whatever is there.
export async function saveSong(song: Song): Promise<void> {
  try {
    await saveRecord(storedSong(song))
  } catch (error) {
    throw new Error('The browser refused to store the song.', { cause: error })
  }
}

// Stores a second song that is all the first is but its title, and resolves
// with its id.
export async function duplicateSong(song: Song): Promise<string> {
  const title = textThatFits('title', `Copy of ${song.title}`)
  const copy = { ...song, id: newId(), title }
  await saveSong(copy)
  return copy.id
}

// Stores a song with no words yet, and resolves with its id.
export async function beginSong(
  title: string,
  artist: string,
): Promise<string> {
  const song = withFields(newSong(newId()), {
    title,
    ...(artist && { artist }),
  })
  await saveSong(song)
  return song.id
}

// The song in a sheet that was pasted or sent, or nothing for a tab, whose
// chords stand over its strings alone.
export function songOfWords(
  sheet: SentSheet,
  id: string,
): { song: Song; told: Told[] } | undefined {
  const read = readSentSheet(sheet, id)
  const isOfWords = read.song.sections.some(({ lines }) =>
    lines.some((line) => line.kind !== 'riff' && chordsOf(line).length > 0),
  )
  return isOfWords ? read : undefined
}
