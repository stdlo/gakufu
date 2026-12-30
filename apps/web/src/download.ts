import { exportMidi, hasSlashes, scoreToFile, type Score } from '@gakufu/core'
import {
  loadMusicXmlWriter,
  loadSlashChords,
  readyMusicXmlWriter,
  readySlashChords,
} from './lazy.ts'

// The name a score's file gets, from its title.
export function fileName(title: string): string {
  return title.trim() || 'Untitled'
}

// How many of the files handed over last can still be read. Safari on a phone
// asks before it saves and may read the file only after the answer, and no
// browser tells the page when it has read one, so there is no moment at which
// a file's address is surely done with. One is given up once this many have
// come after it, and the page holds no more than these in memory.
const KEPT = 3
const addresses: string[] = []

// Hands the browser a file to save.
export function download(
  name: string,
  content: string | Uint8Array<ArrayBuffer>,
  type: string,
): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type }))
  link.download = name
  link.click()
  addresses.push(link.href)
  for (const old of addresses.splice(0, addresses.length - KEPT)) {
    URL.revokeObjectURL(old)
  }
}

// Saves a Gakufu file, which the library opens again. It is JSON, but Safari on
// a phone saves a file it is told is JSON with the ending .json.
export function saveGakufuFile(title: string, file: string): void {
  download(`${fileName(title)}.gakufu`, file, 'application/octet-stream')
}

export function saveCopy(score: Score): void {
  saveGakufuFile(score.title, scoreToFile(score))
}

// Saves a score as MusicXML, for another program.
export async function saveMusicXml(score: Score): Promise<void> {
  const exportMusicXml = readyMusicXmlWriter() ?? (await loadMusicXmlWriter())
  download(
    `${fileName(score.title)}.musicxml`,
    exportMusicXml(score),
    'application/xml',
  )
}

// Saves a score as a MIDI file, as it is played: with the chords of its
// slashes, if it has any.
export async function saveMidi(score: Score): Promise<void> {
  const withSlashChords = hasSlashes(score)
    ? (readySlashChords() ?? (await loadSlashChords()))
    : undefined
  const played = withSlashChords ? withSlashChords(score) : score
  download(`${fileName(score.title)}.mid`, exportMidi(played), 'audio/midi')
}
