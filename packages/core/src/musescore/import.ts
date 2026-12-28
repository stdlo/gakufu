// A MuseScore 3 or 4 score, the .mscx text, into a score. It is first
// written as the MusicXML that says the same, so that both kinds of file go
// through one importer: voices, gaps, instruments, and the report of what
// the model has no place for come out alike.

import type { Score } from '../model.ts'
import { importScoreElement } from '../musicxml/import.ts'
import { checkMeasureCount } from '../musicxml/limits.ts'
import {
  createReporter,
  type ImportReport,
  type Reporter,
} from '../musicxml/report.ts'
import {
  child,
  childrenNamed,
  childText,
  element,
  parseXml,
  type XmlElement,
} from '../musicxml/xml.ts'
import { readPart } from './part.ts'
import { writeHeader } from './writeHeader.ts'
import { writeDescription, writePart } from './writePart.ts'

const OLDEST_VERSION = 3
const NEWEST_VERSION = 4

// Whether an XML text is a MuseScore score, which its first element says.
export function isMscx(text: string): boolean {
  return /<museScore[\s>]/.test(text.slice(0, 1000))
}

// `style` is the text of the file MuseScore 4 keeps the score's style in,
// which MuseScore 3 keeps in the score.
export function importMuseScore(
  { mscx, style }: { mscx: string; style?: string },
  id: string,
): { score: Score; report: ImportReport } {
  const root = parseXml(mscx)
  checkVersion(root)
  const score = child(root, 'Score')
  if (!score) throw new Error('The MuseScore file has no score in it.')
  const styles = style ? parseXml(style) : score
  const isConcertPitch =
    childText(child(styles, 'Style'), 'concertPitch') === '1'
  const reporter = createReporter()
  return importScoreElement(
    writeScore(score, isConcertPitch, reporter),
    id,
    reporter,
  )
}

function checkVersion(root: XmlElement): void {
  const version = Number.parseInt(root.attributes['version'] ?? '', 10)
  if (root.name !== 'museScore' || Number.isNaN(version)) {
    throw new Error('The file is not a MuseScore score.')
  }
  if (version < OLDEST_VERSION) {
    throw new Error(
      `It was saved by MuseScore ${version}, which is too old to read here. ` +
        'Open it in MuseScore 3 or 4, save it there, and open the saved file.',
    )
  }
  if (version > NEWEST_VERSION) {
    throw new Error(
      `It was saved by MuseScore ${version}, which is too new to read here. ` +
        'Export it from MuseScore as MusicXML, and open that.',
    )
  }
}

function writeScore(
  score: XmlElement,
  isConcertPitch: boolean,
  reporter: Reporter,
): XmlElement {
  const staves = childrenNamed(score, 'Staff')
  let staffCount = 0
  const parts = childrenNamed(score, 'Part').flatMap((part) => {
    const first = staffCount
    staffCount += childrenNamed(part, 'Staff').length
    const own = staves.slice(first, staffCount)
    return readPart(part, own, isConcertPitch) ?? []
  })
  const measureCount = parts
    .flatMap((part) => part.staves.map(({ measures }) => measures.length))
    .reduce((most, count) => Math.max(most, count), 0)
  if (measureCount === 0) throw new Error('The MuseScore file has no measures.')
  checkMeasureCount(parts.length, measureCount)
  return element('score-partwise', {}, [
    ...writeHeader(score),
    element(
      'part-list',
      {},
      parts.map((part, index) => writeDescription(part, `P${index + 1}`)),
    ),
    ...parts.map((part, index) =>
      writePart(part, `P${index + 1}`, measureCount, reporter),
    ),
  ])
}
