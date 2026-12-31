// A whole score, or a song, in the fragment of a web address, for giving it to
// someone with nothing uploaded anywhere: `#/shared/1/<id>/<data>/<check>`,
// with a 2 in place of the 1 for a song.
//
// It is in the fragment, never in the path or the query, because a
// browser sends those to the server and keeps the fragment to itself. RFC
// 9110, section 7.1: “The target URI excludes the reference's fragment
// component, if any, since fragment identifiers are reserved for client-side
// processing”.
//
// The data is its Gakufu file, compressed, in letters, digits, `-`,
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
import {
  LINK_KINDS,
  LINK_START,
  LinkError,
  linkText,
  LONGEST_LINK,
  type LinkKind,
} from './linkText.ts'
import type { Score } from './model.ts'

// The largest file a link holds, in bytes. The longest score measured, 333
// measures for the piano, is 493,254. A link of the longest length could
// expand to forty times that, and be slow to read on a phone.
const LARGEST_IN_LINK = 2_000_000

const CUT_SHORT = 'The link is cut short. Ask for the whole link, or a file.'
const CHANGED = 'The link was changed on its way. Ask for it again, or a file.'
const NEWER = 'The link is from a newer Gakufu. Reload, then open it again.'

// The score as whoever opens the link is to have it. Which rows are shown
// under a staff goes along: a guitarist's tablature is how the score is meant
// to be read. Two things do not, being about the writer's own work: which
// measures a take or an import was unsure of, and each measure's place on
// scanned pages, which the link does not carry, with whether it was compared
// with them. The id is in the link beside
// the data.
function forLink(score: Score): Score {
  return {
    ...score,
    id: '',
    measures: score.measures.map(
      ({ recognized: _, compared: _compared, ...meta }) => meta,
    ),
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
    `Too long for a link${size}. Save a copy and send the file.`,
  )
}

// The address that holds a file, on the page that opens it.
export function fileToLink(
  kind: LinkKind,
  id: string,
  text: string,
  page: string,
): string {
  const file = strToU8(text)
  if (file.length > LARGEST_IN_LINK) throw tooLong('')
  const data = toBase64Url(deflateSync(file, { level: 9 }))
  const held = `${idForLink(id)}/${data}`
  const start = `${LINK_START}${LINK_KINDS[kind]}`
  const link = `${page}#${start}/${held}/${checkOf(held)}`
  if (link.length > LONGEST_LINK) {
    const [length, longest] = [link.length, LONGEST_LINK].map((count) =>
      count.toLocaleString('en-US'),
    )
    throw tooLong(`: ${length} characters, and ${longest} is the most`)
  }
  return link
}

export function scoreToLink(score: Score, page: string): string {
  return fileToLink('score', score.id, scoreToFile(forLink(score)), page)
}

// The id, the data, and the check of a whole link, and then only what a chat
// can have put there that a link has inside it too, such as the `_` that
// makes words italic.
const WHOLE = /^([\w-]{1,64})\/([\w-]+)\/([\da-f]{8})[/_-]*$/

// What the file in an address's fragment holds, read under the id it had where
// the link was made. It is a stranger's data, so `read` checks it as a file that
// is opened is, and `isNewer` tells its refusal of a newer Gakufu's file.
export function fromLink<Held>(
  kind: LinkKind,
  fragment: string,
  read: (file: string, id: string) => Held,
  isNewer: (error: unknown) => boolean,
): Held {
  const tooLarge = `The link holds more than a ${kind}. Ask for the ${kind} as a file.`
  const text = linkText(fragment).slice(LINK_START.length)
  const [number = '', ...held] = text.split('/')
  const newest = Math.max(...Object.values(LINK_KINDS))
  if (/^\d+$/.test(number) && Number(number) > newest) {
    throw new LinkError(NEWER)
  }
  if (text.length > LONGEST_LINK) throw new LinkError(tooLarge)
  const [, id, data, check] = WHOLE.exec(held.join('/')) ?? []
  if (number !== String(LINK_KINDS[kind]) || !id || !data || !check) {
    const isCut = (held[2] ?? '').length < CHECK_LENGTH
    throw new LinkError(isCut ? CUT_SHORT : CHANGED)
  }
  if (check !== checkOf(`${id}/${data}`)) throw new LinkError(CHANGED)
  try {
    return read(expand(fromBase64Url(data), LARGEST_IN_LINK), id)
  } catch (error) {
    if (error instanceof ExpandsTooFarError) {
      throw new LinkError(tooLarge, { cause: error })
    }
    // What is left can't be decoded, expanded, or read as what it is said to be.
    throw new LinkError(isNewer(error) ? NEWER : CHANGED, { cause: error })
  }
}

export function scoreFromLink(fragment: string): Score {
  return fromLink(
    'score',
    fragment,
    scoreFromFile,
    (error) => error instanceof NewerFileError,
  )
}
