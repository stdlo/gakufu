// What a book came as, a PDF or photos, read from where it is stored and drawn
// on a canvas: whole to be cleaned, or a part of a page to be shown.

import type { Book } from '@gakufu/pages'
import {
  MOST_PIXELS,
  openDocument,
  OPS,
  PDFDataRangeTransport,
  wordsOn,
  type PDFPageProxy,
} from '@gakufu/reader/pdf'
import type { Word } from '@gakufu/reader/words'
import { PDF_PIECE, type Kind } from './bookBytes.ts'
import { neededBytes } from './neededBytes.ts'

// The six numbers of a flat change of place, as a canvas takes them.
export type Change = [number, number, number, number, number, number]

// How a page came: its size in pixels, and whether it is a scan or a photo,
// and not print from a program.
export type Came = { width: number; height: number; isPicture: boolean }

export type CameAs = {
  look: (number: number) => Promise<Came>
  // Draws the page as it came, that many pixels large, moved by `change`.
  paint: (
    context: OffscreenCanvasRenderingContext2D,
    number: number,
    size: { width: number; height: number },
    change: Change,
  ) => Promise<void>
  // The words that a page which was painted holds as text, for a size as above.
  words: (number: number, size: { width: number }) => Promise<Word[]>
}

// Which book, and what of it is needed to open it.
export type BookKey = Pick<Book, 'id' | 'from' | 'original'> & {
  // What came is on another device, and here only pictures of its pages.
  isPictured?: boolean
}

// No page is cleaned with more pixels than this, which is a sheet of A4 at 300
// dots an inch: it takes ten times as many bytes for a moment.
const MOST_CLEANED = 9_000_000
// A scan is taken at the resolution it has, between these, in dots an inch.
const LEAST_DOTS = 200
const MOST_DOTS = 300
// A page of a PDF is a scan when pictures cover this much of it.
const COVERED = 0.5

function multiplied(one: Change, other: Change): Change {
  const [a, b, c, d, e, f] = one
  const [g, h, i, j, k, l] = other
  return [
    a * g + c * h,
    b * g + d * h,
    a * i + c * j,
    b * i + d * j,
    a * k + c * l + e,
    b * k + d * l + f,
  ]
}

function isChange(value: unknown): value is Change {
  return (
    Array.isArray(value) &&
    value.length === 6 &&
    value.every((one) => typeof one === 'number')
  )
}

// How many pixels wide a picture that a PDF draws is, from what the drawing of
// it is given: its name and size, or the picture itself.
function widthOf(given: unknown[]): number {
  const [first, second] = given
  if (typeof second === 'number') return second
  return typeof first === 'object' &&
    first !== null &&
    'width' in first &&
    typeof first.width === 'number'
    ? first.width
    : 0
}

const PICTURES = [
  OPS.paintImageXObject,
  OPS.paintInlineImageXObject,
  OPS.paintImageMaskXObject,
]

// How much of a page is covered by pictures, and the most dots an inch any of
// them has. Each is drawn on a square of one unit that the changes of place
// before it have made as large as it is on the page.
async function picturesOn(
  page: PDFPageProxy,
): Promise<{ covered: number; dots: number }> {
  const { fnArray, argsArray } = await page.getOperatorList()
  const [left = 0, bottom = 0, right = 0, top = 0] = page.view
  const all = (right - left) * (top - bottom)
  let now: Change = [1, 0, 0, 1, 0, 0]
  const before: Change[] = []
  let covered = 0
  let dots = 0
  for (const [at, what] of fnArray.entries()) {
    const given: unknown[] = argsArray[at] ?? []
    if (what === OPS.save || what === OPS.paintFormXObjectBegin) {
      before.push(now)
    }
    if (what === OPS.restore || what === OPS.paintFormXObjectEnd) {
      now = before.pop() ?? now
    }
    const change = what === OPS.paintFormXObjectBegin ? given[0] : given
    const moves = what === OPS.transform || what === OPS.paintFormXObjectBegin
    if (moves && isChange(change)) now = multiplied(now, change)
    if (!PICTURES.includes(what)) continue
    const [a, b, c, d] = now
    covered += Math.abs(a * d - b * c) / all
    dots = Math.max(dots, widthOf(given) / (Math.hypot(a, b) / 72))
  }
  return { covered, dots }
}

// Hands pdf.js the parts of a stored PDF it asks for.
class StoredPdf extends PDFDataRangeTransport {
  #book: string

  constructor(book: BookKey) {
    super(book.original, null)
    this.#book = book.id
  }

  override requestDataRange(begin: number, end: number): void {
    this.#read(begin, end).catch(() => undefined)
  }

  // A part that is not here and can't be fetched is told to whoever asked for
  // the page.
  async #read(begin: number, end: number): Promise<void> {
    const first = Math.floor(begin / PDF_PIECE)
    const last = Math.floor((end - 1) / PDF_PIECE)
    const numbers = Array.from(
      { length: last - first + 1 },
      (_, index) => first + index,
    )
    const pieces = await Promise.all(
      numbers.map((number) => neededBytes(this.#book, 'pdf', number)),
    )
    const start = first * PDF_PIECE
    const wanted = new Blob(pieces).slice(begin - start, end - start)
    this.onDataRange(begin, new Uint8Array(await wanted.arrayBuffer()))
  }
}

// Opens the PDF a book is stored as. `base` is the address of the app's
// `reader/`.
export function openStoredPdf(book: BookKey, base: string) {
  return openDocument(
    {
      range: new StoredPdf(book),
      rangeChunkSize: PDF_PIECE,
      // Only what a page needs is read, and not the rest of the book.
      disableAutoFetch: true,
      disableStream: true,
      // pdf.js's own worker fetches what decodes pictures, and the fonts that a
      // PDF names and does not hold. This one can't: pdf.js asks the document
      // for its address first, and a worker has none.
      useWorkerFetch: true,
    },
    base,
  )
}

function pagesOfPdf(pdf: Awaited<ReturnType<typeof openStoredPdf>>): CameAs {
  return {
    async look(number) {
      const page = await pdf.getPage(number)
      const inches = page.getViewport({ scale: 1 / 72 })
      const { covered, dots } = await picturesOn(page)
      const isPicture = covered >= COVERED
      const wanted = isPicture
        ? Math.min(MOST_DOTS, Math.max(LEAST_DOTS, dots))
        : MOST_DOTS
      const most = isPicture ? MOST_CLEANED : MOST_PIXELS
      const scale = Math.min(
        wanted,
        Math.sqrt(most / (inches.width * inches.height)),
      )
      return {
        width: Math.round(inches.width * scale),
        height: Math.round(inches.height * scale),
        isPicture,
      }
    },
    async paint(context, number, size, change) {
      const page = await pdf.getPage(number)
      const whole = page.getViewport({ scale: 1 })
      await page.render({
        canvas: null,
        // pdf.js draws on any canvas with a 2D context, as it does under
        // Node; its types name only the document's.
        canvasContext: context as OffscreenCanvasRenderingContext2D &
          CanvasRenderingContext2D,
        viewport: page.getViewport({ scale: size.width / whole.width }),
        transform: change,
      }).promise
      page.cleanup()
    },
    async words(number, { width }) {
      const page = await pdf.getPage(number)
      const whole = page.getViewport({ scale: 1 })
      return wordsOn(page, page.getViewport({ scale: width / whole.width }))
    },
  }
}

function photosOf(book: string, kind: Kind): CameAs {
  const photo = async (number: number) =>
    createImageBitmap(await neededBytes(book, kind, number))
  return {
    async look(number) {
      const picture = await photo(number)
      const { width, height } = picture
      picture.close()
      const scale = Math.min(1, Math.sqrt(MOST_CLEANED / (width * height)))
      return {
        width: Math.round(width * scale),
        height: Math.round(height * scale),
        isPicture: true,
      }
    },
    async paint(context, number, { width, height }, change) {
      const picture = await photo(number)
      context.save()
      context.setTransform(...change)
      context.imageSmoothingQuality = 'high'
      context.drawImage(picture, 0, 0, width, height)
      context.restore()
      picture.close()
    },
    words: async () => [],
  }
}

export async function openCameAs(book: BookKey, base: string): Promise<CameAs> {
  if (book.isPictured) return photosOf(book.id, 'picture')
  return book.from === 'pdf'
    ? pagesOfPdf(await openStoredPdf(book, base))
    : photosOf(book.id, 'photo')
}
