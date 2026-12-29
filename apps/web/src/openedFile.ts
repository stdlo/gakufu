// Reading the files a score is opened from, and keeping what is in them.

import {
  importMidi,
  importMuseScore,
  importMusicXml,
  isMidi,
  isMscx,
  isMscz,
  LARGEST_SCORE_FILE,
  readMscz,
  readMxl,
  scoreFromFile,
  type ImportReport,
  type Score,
} from '@gakufu/core'
import { readPages } from '@gakufu/omr-file'
import { newId, saveScore, saveSource } from './db.ts'
import { tiedToPages, withUnsureOfPages } from './pages.ts'

const MEGABYTE = 1024 * 1024
// The most of an .omr file that is opened. A page's image in one is somewhat
// over a megabyte at most.
const MOST_PAGES_BYTES = 500 * MEGABYTE

async function readBytes(file: File, most: number): Promise<Uint8Array> {
  if (file.size > most) throw new Error('The file is too large.')
  return new Uint8Array(await file.arrayBuffer())
}

// What a chosen file holds: a Gakufu file is JSON, a MIDI file starts
// with "MThd", and MusicXML and MuseScore's files are XML, or a zip
// archive with the XML inside, which starts with "PK".
function readScore(bytes: Uint8Array): {
  score: Score
  // Only a score from another program has this.
  report?: ImportReport
  // Only a score from MusicXML has this.
  musicXml?: string
} {
  if (isMidi(bytes)) return importMidi(bytes, newId())
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (zipped && isMscz(bytes)) return importMuseScore(readMscz(bytes), newId())
  const text = zipped ? readMxl(bytes) : new TextDecoder().decode(bytes)
  const start = text.trimStart()
  if (!zipped && start.startsWith('{')) {
    return { score: scoreFromFile(text, newId()) }
  }
  if (start.startsWith('%PDF')) {
    throw new Error('Press “Import PDF” to see how to turn it into a score.')
  }
  if (!start.startsWith('<')) {
    throw new Error('It is not a Gakufu, MusicXML, MuseScore, or MIDI file.')
  }
  if (isMscx(text)) return importMuseScore({ mscx: text }, newId())
  return { ...importMusicXml(text, newId()), musicXml: text }
}

// Audiveris's project file, which holds the pages a score was read from.
export function isProjectFile(file: File): boolean {
  return /\.omr$/i.test(file.name)
}

// Saves the score in `file`, and with a project file the pages beside it.
export async function saveOpened(
  file: File,
  project: File | undefined,
): Promise<{ id: string; report?: ImportReport }> {
  const { score, report, musicXml } = readScore(
    await readBytes(file, LARGEST_SCORE_FILE),
  )
  const fallback = file.name.replace(/\.[^.]+$/, '')
  const titled = score.title.trim() ? score : { ...score, title: fallback }
  if (!project) {
    await saveScore(titled)
    return { id: titled.id, ...(report && { report }) }
  }
  if (!musicXml) {
    throw new Error('An .omr file goes with the .mxl file made with it.')
  }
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
