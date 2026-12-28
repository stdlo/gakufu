// Compressed MusicXML: a zip whose META-INF/container.xml names the score
// inside it.

import { strToU8, unzipSync, zipSync } from 'fflate'
import {
  child,
  element,
  formatXml,
  MusicXmlError,
  parseXml,
  type XmlElement,
} from './xml.ts'

const CONTAINER_PATH = 'META-INF/container.xml'
const SCORE_PATH = 'score.musicxml'
const MXL_TYPE = 'application/vnd.recordare.musicxml'
const SCORE_TYPE = 'application/vnd.recordare.musicxml+xml'

// Unzipped, the longest scores take some tens of megabytes. A small archive
// can claim to hold far more than memory does.
const LARGEST_FILE = 200_000_000

function extract(archive: Uint8Array, path: string): string {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(archive, {
      filter: ({ name, originalSize }) => {
        if (name !== path) return false
        if (originalSize > LARGEST_FILE) {
          throw new MusicXmlError('The score in the .mxl archive is too large.')
        }
        return true
      },
    })
  } catch (error) {
    if (error instanceof MusicXmlError) throw error
    throw new MusicXmlError('The file is not a readable .mxl archive.', {
      cause: error,
    })
  }
  const bytes = files[path]
  if (!bytes) throw new MusicXmlError(`The .mxl archive has no ${path}.`)
  return decode(bytes)
}

// MusicXML may be UTF-16, which its byte order mark tells.
function decode(bytes: Uint8Array): string {
  const [first, second] = bytes
  if (first === 0xff && second === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes)
  }
  if (first === 0xfe && second === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes)
  }
  return new TextDecoder().decode(bytes)
}

function scorePath(container: XmlElement): string {
  // The first root file is the score; any others are other renderings of
  // it, such as a PDF.
  const rootFile = child(child(container, 'rootfiles'), 'rootfile')
  const path = rootFile?.attributes['full-path']
  if (!path) {
    throw new MusicXmlError(`${CONTAINER_PATH} in the archive names no score.`)
  }
  return path
}

// The MusicXML text inside an .mxl file.
export function readMxl(archive: Uint8Array): string {
  const container = parseXml(extract(archive, CONTAINER_PATH))
  return extract(archive, scorePath(container))
}

// The bytes of an .mxl file that holds this MusicXML text.
export function writeMxl(xml: string): Uint8Array {
  const container = element('container', {}, [
    element('rootfiles', {}, [
      element('rootfile', {
        'full-path': SCORE_PATH,
        'media-type': SCORE_TYPE,
      }),
    ]),
  ])
  return zipSync({
    // The type comes first and uncompressed, so a program can tell what
    // the file is without unzipping it.
    mimetype: [strToU8(MXL_TYPE), { level: 0 }],
    [CONTAINER_PATH]: strToU8(formatXml(container)),
    [SCORE_PATH]: strToU8(xml),
  })
}
