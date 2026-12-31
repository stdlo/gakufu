// Reading the files a score or a song is opened from, and keeping what is in
// them.

import {
  LARGEST_SCORE_FILE,
  textThatFits,
  type ImportReport,
} from '@gakufu/core'
import { tiedToPages, withUnsureOfPages } from '@gakufu/reader/pages'
import type { Song, Told } from '@gakufu/song'
import { newId, saveRecord, saveScore, saveSource } from './db.ts'
import { loadReaders } from './lazy.ts'
import { storedSong } from './stored.ts'

const MEGABYTE = 1024 * 1024
// The most of an .omr file that is opened. A page's image in one is somewhat
// over a megabyte at most.
const MOST_PAGES_BYTES = 500 * MEGABYTE

const NOT_OF_PAGES = 'An .omr file goes with the .mxl file made with it.'

async function readBytes(file: File, most: number): Promise<Uint8Array> {
  if (file.size > most) throw new Error('The file is too large.')
  return new Uint8Array(await file.arrayBuffer())
}

// Audiveris's project file, which holds the pages a score was read from.
export function isProjectFile(file: File): boolean {
  return /\.omr$/i.test(file.name)
}

// A song that says no title of its own has the file's name.
async function saveSong(song: Song, fallback: string): Promise<string> {
  const title = song.title || textThatFits('title', fallback)
  await saveRecord(storedSong({ ...song, title }))
  return song.id
}

// Saves the score or the song in `file`, and with a project file the pages
// beside a score.
export async function saveOpened(
  file: File,
  project: File | undefined,
): Promise<
  { id: string; report?: ImportReport } | { id: string; told: Told[] }
> {
  const { readFile, readPages } = await loadReaders()
  const read = readFile(await readBytes(file, LARGEST_SCORE_FILE), newId())
  const fallback = file.name.replace(/\.[^.]+$/, '')
  if ('song' in read && !project) {
    return { id: await saveSong(read.song, fallback), told: read.told }
  }
  if ('song' in read) throw new Error(NOT_OF_PAGES)
  const { score, report, musicXml } = read
  const titled = score.title.trim() ? score : { ...score, title: fallback }
  if (!project) {
    await saveScore(titled)
    return { id: titled.id, ...(report && { report }) }
  }
  if (!musicXml) throw new Error(NOT_OF_PAGES)
  const { images, layout } = await readPages(
    await readBytes(project, MOST_PAGES_BYTES),
    musicXml,
  )
  // The pages first: they are what may not fit in the browser's storage.
  await saveSource({
    id: titled.id,
    pages: images.map(
      (image) => new Blob([new Uint8Array(image)], { type: 'image/png' }),
    ),
    layout,
  })
  await saveScore(withUnsureOfPages(tiedToPages(titled), layout))
  return { id: titled.id, ...(report && { report }) }
}
