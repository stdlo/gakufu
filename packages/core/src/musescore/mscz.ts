// MuseScore's compressed file: a zip with the score as an .mscx file at its
// top. MuseScore 4 keeps the style beside it, and each part taken out of the
// score as an .mscx file in a folder of its own.

import { unzipSync, type UnzipFileFilter } from 'fflate'

const STYLE_PATH = 'score_style.mss'

// Unzipped, the longest scores take some tens of megabytes. A small archive
// can claim to hold far more than memory does.
const LARGEST_FILE = 200_000_000

const isScore: UnzipFileFilter = ({ name }) => /^[^/]+\.mscx$/i.test(name)

// Whether a zip archive is one of MuseScore's, told by what it holds.
export function isMscz(archive: Uint8Array): boolean {
  let found = false
  try {
    unzipSync(archive, {
      filter: (file) => {
        found ||= isScore(file)
        return false
      },
    })
  } catch {
    // An archive that can't be read is nobody's.
    return false
  }
  return found
}

// The texts inside an .mscz file that make up its score.
export function readMscz(archive: Uint8Array): {
  mscx: string
  style?: string
} {
  let isFound = false
  let isTooLarge = false
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(archive, {
      filter: (file) => {
        const isFirstScore = !isFound && isScore(file)
        isFound ||= isFirstScore
        if (!isFirstScore && file.name !== STYLE_PATH) return false
        isTooLarge ||= file.originalSize > LARGEST_FILE
        return !isTooLarge
      },
    })
  } catch (error) {
    throw new Error('The .mscz file is damaged and can’t be unzipped.', {
      cause: error,
    })
  }
  if (isTooLarge) throw new Error('The score in the .mscz file is too large.')
  const { [STYLE_PATH]: style, ...scores } = files
  const [mscx] = Object.values(scores)
  if (!mscx) throw new Error('The .mscz file has no score in it.')
  const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
  return style
    ? { mscx: decode(mscx), style: decode(style) }
    : { mscx: decode(mscx) }
}
