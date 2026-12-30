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
import { library, newId, putRecord, SONG } from '../db.ts'
import { askToKeep } from '../keeping.ts'
import { storedSong } from '../stored.ts'
import { loadSong } from './songs.ts'

// Stores a song over whatever is there. The commit is asked for at once, since
// a page that is going away is not told that the writes were done.
export async function saveSong(song: Song): Promise<void> {
  const database = await library()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(SONG, 'readwrite')
    putRecord(transaction, storedSong(song))
    transaction.commit()
    transaction.oncomplete = () => resolve()
    transaction.onabort = () =>
      reject(
        new Error('The browser refused to store the song.', {
          cause: transaction.error,
        }),
      )
  })
  // The song is stored whatever the browser answers.
  void askToKeep().catch(() => undefined)
}

// Stores a second song that is all the first is but its title, and resolves
// with its id.
export async function duplicateSong(id: string): Promise<string> {
  const stored = await loadSong(id)
  if (!stored) throw new Error('It is no longer in the library.')
  const title = textThatFits('title', `Copy of ${stored.title}`)
  const copy = { ...stored.song, id: newId(), title }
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
