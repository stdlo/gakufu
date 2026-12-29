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
// and `_`. The check is a hash of the id and the data, which tells a link that
// was damaged on its way and says nothing of who made it. It stands last, so
// that a link that was cut short has none.

import { deflateSync, strToU8 } from 'fflate'
import { NewerFileError, scoreFromFile, scoreToFile } from './file.ts'
import {
  CHECK_LENGTH,
  checkOf,
  expand,
  ExpandsTooFarError,
  fromBase64Url,
  toBase64Url,
} from './fragment.ts'
import { LINK_START, LinkError, linkText, LONGEST_LINK } from './linkText.ts'
import type { Score } from './model.ts'

// The way the rest of the fragment is written. Another way gets another
// number, so that each is told from the others.
const VERSION = 1

// The largest file a link holds, in bytes. The longest score measured, 333
// measures for the piano, is 493,254. A link of the longest length could
// expand to forty times that, and be slow to read on a phone.
const LARGEST_IN_LINK = 2_000_000

const CUT_SHORT =
  'The link is cut short, so part of the score is missing. Ask for the whole ' +
  'link, or for the score as a file.'
const CHANGED =
  'The link was changed on its way, so its score can’t be read. Ask for it ' +
  'again, or for the score as a file.'
const NEWER =
  'The link was made by a newer Gakufu than this one. Reload the page to get ' +
  'the newest, then open the link again.'
const TOO_LARGE =
  'The link holds more than a score sent as a link does, so it was not ' +
  'opened. Ask for the score as a file.'

// The score as whoever opens the link is to have it. Which rows are shown
// under a staff goes along: a guitarist's tablature is how the score is meant
// to be read. Two things do not, being about the writer's own work: which
// measures a take or an import was unsure of, and each measure's place on
// scanned pages, which the link does not carry. The id is in the link beside
// the data.
function forLink(score: Score): Score {
  return {
    ...score,
    id: '',
    measures: score.measures.map(({ recognized: _, ...meta }) => meta),
    parts: score.parts.map((part) => ({
      ...part,
      staves: part.staves.map((staff) => ({
        ...staff,
        measures: staff.measures.map(
          ({ unsureOf: _, unsureFrom: _from, passed: _passed, ...measure }) =>
            measure,
        ),
      })),
    })),
  }
}

// An id as a link can hold it. The app's own are all of these characters.
function idForLink(id: string): string {
  return id.replaceAll(/[^\w-]/g, '-').slice(0, 64) || '-'
}

function tooLong(size: string): LinkError {
  return new LinkError(
    `This score is too long for a link${size}. Save a copy and send the file ` +
      'instead.',
  )
}

// The address that holds a score, on the page that opens it.
export function scoreToLink(score: Score, page: string): string {
  const file = strToU8(scoreToFile(forLink(score)))
  if (file.length > LARGEST_IN_LINK) throw tooLong('')
  const data = toBase64Url(deflateSync(file, { level: 9 }))
  const held = `${idForLink(score.id)}/${data}`
  const link = `${page}#${LINK_START}${VERSION}/${held}/${checkOf(held)}`
  if (link.length > LONGEST_LINK) {
    const [length, longest] = [link.length, LONGEST_LINK].map((count) =>
      count.toLocaleString('en-US'),
    )
    throw tooLong(
      `: it would be ${length} characters, and ${longest} is the most that ` +
        'arrives whole',
    )
  }
  return link
}

// The id, the data, and the check of a whole link, and then only what a chat
// can have put there that a link has inside it too, such as the `_` that
// makes words italic.
const WHOLE = /^([\w-]{1,64})\/([\w-]+)\/([\da-f]{8})[/_-]*$/

// The score in an address's fragment, under the id it had where the link was
// made. It is a stranger's data, so it is checked as a file that is opened is.
export function scoreFromLink(fragment: string): Score {
  const text = linkText(fragment).slice(LINK_START.length)
  const [version = '', ...held] = text.split('/')
  if (/^\d+$/.test(version) && Number(version) > VERSION) {
    throw new LinkError(NEWER)
  }
  if (text.length > LONGEST_LINK) throw new LinkError(TOO_LARGE)
  const [, id, data, check] = WHOLE.exec(held.join('/')) ?? []
  if (version !== String(VERSION) || !id || !data || !check) {
    const isCut = (held[2] ?? '').length < CHECK_LENGTH
    throw new LinkError(isCut ? CUT_SHORT : CHANGED)
  }
  if (check !== checkOf(`${id}/${data}`)) throw new LinkError(CHANGED)
  try {
    return scoreFromFile(expand(fromBase64Url(data), LARGEST_IN_LINK), id)
  } catch (error) {
    if (error instanceof ExpandsTooFarError) {
      throw new LinkError(TOO_LARGE, { cause: error })
    }
    // What is left can't be decoded, expanded, or read as a score.
    const why = error instanceof NewerFileError ? NEWER : CHANGED
    throw new LinkError(why, { cause: error })
  }
}
