// A whole score in the fragment of a web address, for giving it to someone
// with nothing uploaded anywhere: `#/shared/1/<id>/<data>/<check>`.
//
// The score is in the fragment, never in the path or the query, because a
// browser sends those to the server and keeps the fragment to itself. RFC
// 9110, section 7.1: “The target URI excludes the reference's fragment
// component, if any, since fragment identifiers are reserved for client-side
// processing”.
//
// The data is the score's Gakufu file, compressed, in letters, digits, `-`,
// and `_`. The check stands last, so that a link that was cut short has none,
// and is of letters and digits, since a chat may leave a dash that ends an
// address out of it.

import { deflateSync, Inflate, strToU8 } from 'fflate'
import {
  LARGEST_SCORE_FILE,
  NewerFileError,
  scoreFromFile,
  scoreToFile,
} from './file.ts'
import { hashOf } from './hash.ts'
import type { Score } from './model.ts'

// Thrown when a link holds no score that can be opened. Its message is for
// the person who opened the link.
export class ScoreLinkError extends Error {}

const START = '#/shared/'
// The way the rest of the fragment is written. Another way gets another
// number, so that each is told from the others.
const VERSION = 1
const CHECK_LENGTH = 8

const CUT_SHORT =
  'The link is cut short, so part of the score is missing. Ask for the whole ' +
  'link, or for the score as a file.'
const CHANGED =
  'The link was changed on its way, so its score can’t be read. Ask for it ' +
  'again, or for the score as a file.'
const NEWER =
  'The link was made by a newer Gakufu than this one. Reload the page to get ' +
  'the newest, then open the link again.'
const TOO_LARGE = 'The score in the link is too large to open.'

function checkOf(text: string): string {
  return hashOf(text).toString(16).padStart(CHECK_LENGTH, '0')
}

function toBase64Url(bytes: Uint8Array): string {
  const characters = Array.from(bytes, (byte) => String.fromCharCode(byte))
  return btoa(characters.join(''))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

function fromBase64Url(text: string): Uint8Array {
  const characters = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(characters, (character) => character.charCodeAt(0))
}

// How many compressed bytes are expanded at a time. Each byte becomes about a
// thousand at most, so no step goes far past the limit before it is noticed.
const STEP = 1024

// The text in compressed bytes. A few of them can expand to more than memory
// holds, so it stops at the size of the largest file that is opened.
function inflate(bytes: Uint8Array): string {
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  const inflater = new Inflate((chunk, isLast) => {
    size += chunk.length
    if (size > LARGEST_SCORE_FILE) throw new ScoreLinkError(TOO_LARGE)
    text += decoder.decode(chunk, { stream: !isLast })
  })
  for (let at = 0; at < bytes.length; at += STEP) {
    inflater.push(bytes.subarray(at, at + STEP), at + STEP >= bytes.length)
  }
  return text
}

// The score as whoever opens the link is to have it. Which rows are shown
// under a staff goes along: a guitarist's tablature is how the score is meant
// to be read. Two things do not, being about the writer's own work: which
// measures a take was unsure of, and each measure's place on scanned pages,
// which the link does not carry. The id is in the link beside the data.
function forLink(score: Score): Score {
  return {
    ...score,
    id: '',
    measures: score.measures.map(({ recognized: _, ...meta }) => meta),
    parts: score.parts.map((part) => ({
      ...part,
      staves: part.staves.map((staff) => ({
        measures: staff.measures.map(({ unsureOf: _, ...measure }) => measure),
      })),
    })),
  }
}

// The fragment that holds a score.
export function scoreToLink(score: Score): string {
  const file = strToU8(scoreToFile(forLink(score)))
  const data = toBase64Url(deflateSync(file, { level: 9 }))
  const held = `${score.id}/${data}`
  return `${START}${VERSION}/${held}/${checkOf(held)}`
}

// Whether an address's fragment is a score's, whole or not.
export function isScoreLink(fragment: string): boolean {
  return fragment.startsWith(START)
}

// The score in a fragment, under the id it had where the link was made. It is
// a stranger's data, so it is checked as a file that is opened is.
export function scoreFromLink(fragment: string): Score {
  const [version = '', id = '', data = '', check = ''] = fragment
    .slice(START.length)
    .split('/')
  if (/^\d+$/.test(version) && Number(version) > VERSION) {
    throw new ScoreLinkError(NEWER)
  }
  if (check.length < CHECK_LENGTH) throw new ScoreLinkError(CUT_SHORT)
  if (
    version !== String(VERSION) ||
    check !== checkOf(`${id}/${data}`) ||
    !/^[\w-]+$/.test(id)
  ) {
    throw new ScoreLinkError(CHANGED)
  }
  try {
    return scoreFromFile(inflate(fromBase64Url(data)), id)
  } catch (error) {
    if (error instanceof ScoreLinkError) throw error
    if (error instanceof NewerFileError) {
      throw new ScoreLinkError(NEWER, { cause: error })
    }
    // What can't be decoded, expanded, or read as a score.
    throw new ScoreLinkError(CHANGED, { cause: error })
  }
}
