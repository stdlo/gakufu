// The readers of other programs' files, and of Gakufu's own: MusicXML,
// MuseScore's files, MIDI, and Audiveris's project files.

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

export { importMusicXml, readMxl }
export { readPages } from '@gakufu/omr-file'

// What a chosen file holds: a Gakufu file is JSON, a MIDI file starts
// with "MThd", and MusicXML and MuseScore's files are XML, or a zip
// archive with the XML inside, which starts with "PK".
export function readScore(
  bytes: Uint8Array,
  id: string,
): {
  score: Score
  // Only a score from another program has this.
  report?: ImportReport
  // Only a score from MusicXML has this.
  musicXml?: string
} {
  if (isMidi(bytes)) return importMidi(bytes, id)
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (zipped && isMscz(bytes)) return importMuseScore(readMscz(bytes), id)
  const text = zipped ? readMxl(bytes) : new TextDecoder().decode(bytes)
  const start = text.trimStart()
  if (!zipped && start.startsWith('{')) {
    return { score: scoreFromFile(text, id) }
  }
  if (start.startsWith('%PDF')) {
    throw new Error('A PDF opens from “Import PDF”.')
  }
  if (!start.startsWith('<')) {
    throw new Error('It is not a Gakufu, MusicXML, MuseScore, or MIDI file.')
  }
  if (isMscx(text)) return importMuseScore({ mscx: text }, id)
  return { ...importMusicXml(text, id), musicXml: text }
}
