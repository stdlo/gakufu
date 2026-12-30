// The readers of other programs' files, and of Gakufu's own: MusicXML,
// MuseScore's files, MIDI, ChordPro and other text with chords in it, and
// Audiveris's project files.

import {
  importMidi,
  importMuseScore,
  importMusicXml,
  isMidi,
  isMscx,
  isMscz,
  readMscz,
  readMxl,
  scoreFromFile,
  type ImportReport,
  type Score,
} from '@gakufu/core'
import {
  isTabAlone,
  readSong,
  songFromFile,
  type Song,
  type Told,
} from '@gakufu/song'

export { importMusicXml, readMxl }
export { readPages } from '@gakufu/omr-file'

// The words with chords in a text file, which an older program may have written
// in the letters of Windows.
function readSongText(
  bytes: Uint8Array,
  id: string,
): { song: Song; told: Told[] } {
  // No text has this, and nearly every other file does.
  if (bytes.includes(0)) {
    throw new Error(
      'It is not a Gakufu, MusicXML, MuseScore, MIDI, or ChordPro file.',
    )
  }
  let text
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes)
  }
  const read = readSong(text, id)
  if (isTabAlone(read.song)) {
    throw new Error('It is a tab with no words. Paste it in “Paste a tab”.')
  }
  return read
}

// What a chosen file holds: a Gakufu file is JSON, a MIDI file starts
// with "MThd", and MusicXML and MuseScore's files are XML, or a zip
// archive with the XML inside, which starts with "PK". Any other text is a
// song's, as ChordPro is, which may start with a "{" too.
export function readFile(
  bytes: Uint8Array,
  id: string,
):
  | {
      score: Score
      // Only a score from another program has this.
      report?: ImportReport
      // Only a score from MusicXML has this.
      musicXml?: string
    }
  // A song, and what its text has that was left out of it or guessed.
  | { song: Song; told: Told[] } {
  if (isMidi(bytes)) return importMidi(bytes, id)
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (zipped && isMscz(bytes)) return importMuseScore(readMscz(bytes), id)
  const text = zipped ? readMxl(bytes) : new TextDecoder().decode(bytes)
  const start = text.trimStart()
  if (!zipped && /^\{\s*"/.test(start)) {
    return /^\{\s*"format"\s*:\s*"gakufu-song"/.test(start)
      ? { song: songFromFile(text, id), told: [] }
      : { score: scoreFromFile(text, id) }
  }
  if (start.startsWith('%PDF')) {
    throw new Error('A PDF opens from “Import PDF”.')
  }
  if (!start.startsWith('<')) return readSongText(bytes, id)
  if (isMscx(text)) return importMuseScore({ mscx: text }, id)
  return { ...importMusicXml(text, id), musicXml: text }
}
