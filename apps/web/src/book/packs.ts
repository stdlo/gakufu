// What of a book's stored bytes goes to a person's other devices, and in which
// files. Several pages go in one file, so that few are sent, and a file is small
// enough that the page in sight does not wait for many others.
//
// What came is large beside its cleaned pages, and only shows how they were. So
// it goes only for the pages that are shown as they came: as it is where that is
// photos, or a PDF that takes less than its pages would as pictures. All of what
// came stays on the device that took it.

import type { Book, BookPage } from '@gakufu/pages'
import { PDF_PIECE, type Kind } from './bookBytes.ts'

// A record of a book's bytes. A page that was cleaned again has another
// `version` of its picture.
export type Need = { kind: Kind; number: number; version?: string }

// Where in a file one is, and what kind of file it is by itself.
export type Item = Need & { type: string; from: number; to: number }

// A file at the place: its id there, how many bytes it has, and what is in it.
export type Pack = { id: string; bytes: number; holds: Item[] }

// A book with the files its pages are in, those of them that are sent.
export type PackedBook = Book & { packs?: Pack[] }

// A file is no longer filled once it has this many bytes.
const PACK_BYTES = 1_000_000
// The most files of one book: a place takes 400 with one write.
const MOST_PACKS = 300
// About how many bytes a page takes as a picture of how it came: a scan as a
// JPEG, and print as a PNG.
const SCAN_BYTES = 1_500_000
const PRINT_BYTES = 250_000

const isSame = (one: Need, other: Need) =>
  one.kind === other.kind &&
  one.number === other.number &&
  one.version === other.version

function isShownAsItCame({ cleaned, asItWas }: BookPage): boolean {
  return !cleaned || asItWas === true
}

function pictureBytes({ cleaned, isPicture }: BookPage): number {
  return cleaned || isPicture ? SCAN_BYTES : PRINT_BYTES
}

const sumOf = (sizes: number[]) => sizes.reduce((sum, size) => sum + size, 0)

// Every file's items.
export function itemsIn(book: Pick<PackedBook, 'packs'>): Item[] {
  return (book.packs ?? []).flatMap(({ holds }) => holds)
}

// Whether the pages of a PDF that are shown as they came go as the PDF, and not
// as pictures. What was sent of either stays the choice.
function goesAsPdf(book: PackedBook): boolean {
  const kinds = new Set(itemsIn(book).map(({ kind }) => kind))
  if (kinds.has('pdf')) return true
  const shown = book.pages.filter(isShownAsItCame)
  return (
    !kinds.has('picture') && book.original <= sumOf(shown.map(pictureBytes))
  )
}

function cleanedOf({ number, version }: BookPage): Need {
  return { kind: 'cleaned', number, ...(version && { version }) }
}

// Whether a device that has not what a book came as can show a page as it came.
export function hasAsItCame(book: PackedBook, { number }: BookPage): boolean {
  return itemsIn(book).some(
    (item) =>
      item.kind === 'pdf' ||
      (item.kind !== 'cleaned' && item.number === number),
  )
}

// What a device needs to show some pages of a book, in their order.
export function neededFor(book: PackedBook, pages: BookPage[]): Need[] {
  const asPdf = book.from === 'pdf' && goesAsPdf(book)
  const kind: Kind = book.from === 'photos' ? 'photo' : 'picture'
  const ofPages = pages.flatMap((page) => {
    const cleaned: Need[] = page.cleaned ? [cleanedOf(page)] : []
    const cameSo: Need = { kind, number: page.number }
    return isShownAsItCame(page) && !asPdf ? [...cleaned, cameSo] : cleaned
  })
  if (!asPdf || !pages.some(isShownAsItCame)) return ofPages
  const pieces = Math.ceil(book.original / PDF_PIECE)
  return [
    ...ofPages,
    ...Array.from({ length: pieces }, (_, number): Need => ({
      kind: 'pdf',
      number,
    })),
  ]
}

// The files with something in them that is still so, and those items alone: a
// page that was cleaned again is no longer in the one it was in.
function current(book: PackedBook): Pack[] {
  const cleaned = book.pages.flatMap((page) =>
    page.cleaned ? [cleanedOf(page)] : [],
  )
  return (book.packs ?? [])
    .map((pack) => ({
      ...pack,
      holds: pack.holds.filter(
        (item) =>
          item.kind !== 'cleaned' || cleaned.some((one) => isSame(one, item)),
      ),
    }))
    .filter(({ holds }) => holds.length > 0)
}

export function withCurrentPacks<Packed extends PackedBook>(
  book: Packed,
): Packed {
  return book.packs ? { ...book, packs: current(book) } : book
}

// What is still to be sent before another device can show all of a book.
export function lacking(book: PackedBook): Need[] {
  const sent = itemsIn(book)
  return neededFor(book, book.pages).filter(
    (need) => !sent.some((item) => isSame(item, need)),
  )
}

// The file that has something, and where in it that is.
export function packWith(
  book: PackedBook,
  need: Need,
): { pack: Pack; item: Item } | undefined {
  for (const pack of book.packs ?? []) {
    const item = pack.holds.find((one) => isSame(one, need))
    if (item) return { pack, item }
  }
  return undefined
}

// About how many bytes something of a book takes at a place.
function bytesOf(book: PackedBook, { kind, number }: Need): number {
  const page = book.pages.find((one) => one.number === number)
  switch (kind) {
    case 'cleaned':
      return page?.cleaned?.bytes ?? 0
    case 'photo':
      return book.original / book.pages.length
    case 'picture':
      return page ? pictureBytes(page) : 0
    case 'pdf':
      return Math.min(PDF_PIECE, book.original - number * PDF_PIECE)
  }
}

const bytesOfAll = (book: PackedBook, needs: Need[]) =>
  Math.round(sumOf(needs.map((need) => bytesOf(book, need))))

// About how many bytes a book takes at a place, all of it.
export function takesToSend(book: PackedBook): number {
  return bytesOfAll(book, neededFor(book, book.pages))
}

// About how many of them are still to go.
export function leftToSend(book: PackedBook): number {
  return bytesOfAll(book, lacking(book))
}

// The next file of a book: what of `needs` goes in it, read one after another
// until it is full, and all of it as one file.
export async function nextPack(
  book: PackedBook,
  needs: Need[],
  read: (need: Need) => Promise<Blob>,
): Promise<{ file: Blob; holds: Item[] }> {
  const full = Math.max(PACK_BYTES, takesToSend(book) / MOST_PACKS)
  const blobs: Blob[] = []
  const holds: Item[] = []
  let size = 0
  for (const need of needs) {
    if (size >= full) break
    const blob = await read(need)
    // A page more would make the file much larger than it is to be.
    if (size > 0 && size + blob.size > full * 1.5) break
    holds.push({ ...need, type: blob.type, from: size, to: size + blob.size })
    blobs.push(blob)
    size += blob.size
  }
  return { file: new Blob(blobs), holds }
}
