// What syncs of pages kept as pictures, as it is sealed: a score that is pages,
// a book, what is written on one page of it, and a score's scan. Where two
// devices changed the same while apart, one is made of both: each of its parts
// is the one that was changed, and of a part that both changed the later. Of
// what is written on a page nothing is dropped.

import { framed, type PagesPiece } from '@gakufu/pages'
import type { AnyContent, OfPages } from '@gakufu/place'
import type { SentScan } from '../besides.ts'
import { linesSent, linesToSend, type Line } from '../book/lines.ts'
import type { Pack, PackedBook } from '../book/packs.ts'
import type { StoredPiece } from '../stored.ts'

export type PieceContent = {
  kind: 'piece'
  piece: Omit<PagesPiece, 'id'>
  pages: number
}
export type BookContent = { kind: 'book'; book: PackedBook }
export type MarksContent = {
  kind: 'marks'
  book: string
  page: number
  lines: number[][]
}
export type ScanContent = { kind: 'scan'; score: string; scan?: SentScan }

type Contents = {
  piece: PieceContent
  book: BookContent
  marks: MarksContent
  scan: ScanContent
}

// Whether something of pages is of a kind. Only the person's own devices can
// have sealed it, and one with a later form of it says so, so what is in it is
// not looked at again.
export function isOfKind<Kind extends keyof Contents>(
  content: OfPages,
  kind: Kind,
): content is Contents[Kind] {
  return content.kind === kind
}

// The same of what may be anything that syncs, or nothing.
export function ofKind<Kind extends keyof Contents>(
  content: AnyContent | undefined,
  kind: Kind,
): Contents[Kind] | undefined {
  if (!content || !('pages' in content)) return undefined
  return isOfKind(content.pages, kind) ? content.pages : undefined
}

export function pieceContent({ piece, pages }: StoredPiece): PieceContent {
  const { id: _, ...rest } = piece
  return { kind: 'piece', piece: rest, pages }
}

export function marksContent(
  book: string,
  page: number,
  lines: Line[],
): MarksContent {
  return { kind: 'marks', book, page, lines: linesToSend(lines) }
}

export const linesIn = ({ lines }: MarksContent): Line[] => linesSent(lines)

const isEqual = (one: unknown, other: unknown) =>
  JSON.stringify(one) === JSON.stringify(other)

// Two devices' versions of something, what both had before where that is known,
// and whether this device's is the later.
export type Versions<Of> = {
  ours: Of
  theirs: Of
  base: Of | undefined
  isOursLater: boolean
}

// The one that was changed since `before`, which is empty where that is not
// known, or the later where both were.
function either<Of>(
  ours: Of,
  theirs: Of,
  before: Of[],
  isOursLater: boolean,
): Of {
  if (before.some((one) => isEqual(ours, one))) return theirs
  if (before.some((one) => isEqual(theirs, one))) return ours
  return isOursLater ? ours : theirs
}

// Something with its fields, each by itself as `either` has it.
function eachField<Of extends object>(versions: Versions<Of>): Of {
  const { ours, theirs, base, isOursLater } = versions
  const made = { ...theirs, ...ours }
  for (const field in made) {
    const before = base ? [base[field]] : []
    const one = either(ours[field], theirs[field], before, isOursLater)
    if (one === undefined) delete made[field]
    else made[field] = one
  }
  return made
}

export function piecesTogether({
  ours,
  theirs,
  base,
  isOursLater,
}: Versions<PieceContent>): PieceContent {
  const piece = eachField({
    ours: ours.piece,
    theirs: theirs.piece,
    base: base?.piece,
    isOursLater,
  })
  // How many pages it is on goes with which they are.
  const pages = isEqual(piece.parts, ours.piece.parts)
    ? ours.pages
    : theirs.pages
  return { kind: 'piece', piece, pages }
}

// The files of both, but for those that one of the two dropped since.
function packsTogether(ours: Pack[], theirs: Pack[], base: Pack[]): Pack[] {
  const has = (packs: Pack[], { id }: Pack) =>
    packs.some((one) => one.id === id)
  return [
    ...theirs.filter((pack) => has(ours, pack) || !has(base, pack)),
    ...ours.filter((pack) => !has(theirs, pack) && !has(base, pack)),
  ]
}

export function booksTogether(versions: Versions<PackedBook>): PackedBook {
  const { ours, theirs, base, isOursLater } = versions
  const packs = packsTogether(
    ours.packs ?? [],
    theirs.packs ?? [],
    base?.packs ?? [],
  )
  const pages = theirs.pages.map((page, index) =>
    either(
      ours.pages[index] ?? page,
      page,
      base?.pages.slice(index, index + 1) ?? [],
      isOursLater,
    ),
  )
  return {
    ...eachField(versions),
    pages: framed(pages, theirs.from),
    packs,
  }
}
