// Reads the tab or the chord sheet that a tab's page sent in the fragment of
// Gakufu's address.

import { writtenShape, type GivenShape } from './chordsheet/shapes.ts'
import {
  CHECK_LENGTH,
  checkOf,
  expand,
  ExpandsTooFarError,
  fromBase64Url,
} from './fragment.ts'
import { LONGEST_TEXT } from './file.ts'
import { LinkError } from './linkText.ts'
import {
  SHEET_START,
  SHEET_VERSION,
  type SheetOnPage,
} from './sheetFragment.ts'

export type SentSheet = Omit<SheetOnPage, 'shapes'> & { shapes: GivenShape[] }

// In bytes: far more than any one song takes.
const LARGEST_SHEET = 1024 * 1024
// In characters: a sheet of that size that nothing makes smaller.
const LONGEST_DATA = Math.ceil((LARGEST_SHEET * 4) / 3)
const MOST = { capo: 12, shapes: 500, strings: 8, fret: 36 }

const NOT_WHOLE =
  'The tab did not arrive whole. Go back to its page and send it again, or ' +
  'copy its text and paste it here.'
const NEWER =
  'The tab was sent by a newer script than this Gakufu can read. Reload the ' +
  'page to get the newest, then send the tab again.'
const TOO_LARGE = 'The tab that was sent is too long to be one song.'

// Whether an address's fragment is a sheet's, whole or not.
export function isSheetLink(fragment: string): boolean {
  return fragment.startsWith(SHEET_START)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isWithin(value: unknown, least: number, most: number): boolean {
  return (
    Number.isInteger(value) && Number(value) >= least && Number(value) <= most
  )
}

function isShape(value: unknown): value is SheetOnPage['shapes'][number] {
  if (!isObject(value)) return false
  const { name, frets } = value
  return (
    typeof name === 'string' &&
    Array.isArray(frets) &&
    isWithin(frets.length, 1, MOST.strings) &&
    frets.every((fret) => fret === null || isWithin(fret, 0, MOST.fret))
  )
}

// Whether it is a sheet but for its shapes, each of which is looked at by
// itself.
function isSheet(
  value: unknown,
): value is Omit<SheetOnPage, 'shapes'> & { shapes: unknown[] } {
  return (
    isObject(value) &&
    ['text', 'title', 'artist', 'tuning', 'key'].every(
      (name) => typeof value[name] === 'string',
    ) &&
    isWithin(value.capo, 0, MOST.capo) &&
    Array.isArray(value.shapes) &&
    value.shapes.length <= MOST.shapes
  )
}

function jsonIn(data: string): unknown {
  try {
    return JSON.parse(expand(fromBase64Url(data), LARGEST_SHEET))
  } catch (error) {
    const isTooLarge = error instanceof ExpandsTooFarError
    throw new LinkError(isTooLarge ? TOO_LARGE : NOT_WHOLE, {
      cause: error,
    })
  }
}

// The sheet in a fragment. Anyone can write one, so it is checked as any
// stranger's data is.
export function sheetFromLink(fragment: string): SentSheet {
  const [version = '', data = '', check = ''] = fragment
    .slice(SHEET_START.length)
    .split('/')
  if (/^\d+$/.test(version) && Number(version) > SHEET_VERSION) {
    throw new LinkError(NEWER)
  }
  if (data.length > LONGEST_DATA) throw new LinkError(TOO_LARGE)
  if (
    version !== String(SHEET_VERSION) ||
    check.length !== CHECK_LENGTH ||
    check !== checkOf(data)
  ) {
    throw new LinkError(NOT_WHOLE)
  }
  const sheet = jsonIn(data)
  if (!isSheet(sheet)) throw new LinkError(NOT_WHOLE)
  return {
    ...sheet,
    // Cut to what a file of the score made of it can hold.
    title: sheet.title.slice(0, LONGEST_TEXT.title),
    artist: sheet.artist.slice(0, LONGEST_TEXT.composer),
    // A shape that no guitar here has is left out, and the tab is still whole.
    shapes: sheet.shapes.filter(isShape).map(({ name, frets: given }) => {
      const frets = given.map((fret) => fret ?? undefined)
      return { name, written: writtenShape(frets), frets }
    }),
  }
}
