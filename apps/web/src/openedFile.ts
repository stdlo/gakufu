// Reading the files a score or a song is opened from, and keeping what is in
// them.

import {
  LARGEST_SCORE_FILE,
  textThatFits,
  type ImportReport,
  type Score,
} from '@gakufu/core'
import { tiedToPages, withUnsureOfPages } from '@gakufu/reader/pages'
import type { Original } from '@gakufu/reader/pieceFile'
import type { Song, Told } from '@gakufu/song'
import { newId, saveRecord, saveScore, saveSource } from './db.ts'
import { loadReaders } from './lazy.ts'
import { storedSong } from './stored.ts'

const MEGABYTE = 1024 * 1024
// The most of an .omr file that is opened. A page's image in one is somewhat
// over a megabyte at most.
const MOST_PAGES_BYTES = 500 * MEGABYTE
// The most of a Gakufu file, which may have in it every page of a long piece.
const MOST_GAKUFU_BYTES = 200 * MEGABYTE

const NOT_OF_PAGES = 'An .omr file goes with the .mxl file made with it.'

async function readBytes(file: File, most: number): Promise<Uint8Array> {
  if (file.size > most) throw new Error('The file is too large.')
  return new Uint8Array(await file.arrayBuffer())
}

export function isGakufuFile(file: File): boolean {
  return /\.gakufu$/i.test(file.name)
}

export function readScoreFile(file: File): Promise<Uint8Array> {
  return readBytes(
    file,
    isGakufuFile(file) ? MOST_GAKUFU_BYTES : LARGEST_SCORE_FILE,
  )
}

// A PDF, or a photo of a page: what is read into notes or kept as pages.
export function isOfPages({ name, type }: File): boolean {
  return /\.(pdf|png|jpe?g)$/i.test(name) || /^image\/(png|jpeg)$/.test(type)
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

// Saves a score and the pages it was read from.
export async function saveWithOriginal(
  score: Score,
  { pages, layout }: Original,
): Promise<void> {
  // The pages first: they are what may not fit in the browser's storage.
  await saveSource({
    id: score.id,
    pages: pages.map((page) => new Blob([page], { type: 'image/png' })),
    layout,
  })
  await saveScore(score)
}

// What was opened: a score, with what importing it dropped or changed, or a
// song, with what reading it left out.
type Opened =
  | { id: string; report?: ImportReport }
  | { id: string; told: Told[] }

// Saves the one score in the files that were chosen or dropped, or says why
// not. An .mxl file may come with the .omr file made with it.
export async function openChosen(
  files: File[],
): Promise<Opened | { refusal: string }> {
  const projects = files.filter(isProjectFile)
  const [file, ...others] = files.filter((chosen) => !isProjectFile(chosen))
  if (!file) {
    return { refusal: 'An .omr file needs its .mxl file. Choose both at once.' }
  }
  if (others.length > 0 || projects.length > 1) {
    return { refusal: 'One score at a time: a file, or an .mxl with its .omr.' }
  }
  try {
    return await saveOpened(file, projects[0])
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error)
    return { refusal: `${file.name} could not be opened. ${why}` }
  }
}

// Saves the score or the song in `file`, and with a project file the pages
// beside a score.
export async function saveOpened(
  file: File,
  project: File | undefined,
): Promise<Opened> {
  const { readFile, readPages } = await loadReaders()
  const read = readFile(await readScoreFile(file), newId())
  const fallback = file.name.replace(/\.[^.]+$/, '')
  if ('song' in read && !project) {
    return { id: await saveSong(read.song, fallback), told: read.told }
  }
  if ('song' in read) throw new Error(NOT_OF_PAGES)
  const { score, report, musicXml, original } = read
  const titled = score.title.trim() ? score : { ...score, title: fallback }
  if (!project) {
    if (original) await saveWithOriginal(titled, original)
    else await saveScore(titled)
    return { id: titled.id, ...(report && { report }) }
  }
  if (!musicXml) throw new Error(NOT_OF_PAGES)
  const { images, layout } = await readPages(
    await readBytes(project, MOST_PAGES_BYTES),
    musicXml,
  )
  const pages = images.map((image) => new Uint8Array(image))
  const marked = withUnsureOfPages(tiedToPages(titled), layout)
  await saveWithOriginal(marked, { pages, layout })
  return { id: titled.id, ...(report && { report }) }
}
