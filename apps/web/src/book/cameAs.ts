// What a book came as, a PDF or photos, read from where it is stored and drawn
// on a canvas: whole to be cleaned, or a part of a page to be shown.

import type { Book } from '@gakufu/pages'
import { openDocument, PDFDataRangeTransport } from '@gakufu/reader/pdf'
import {
  lookAt,
  MOST_CLEANED,
  wordsOn,
  type Came,
  type Change,
} from '@gakufu/reader/pdfPage'
import type { Word } from '@gakufu/reader/words'
import { PDF_PIECE, type Kind } from './bookBytes.ts'
import { neededBytes } from './neededBytes.ts'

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
      return lookAt(await pdf.getPage(number))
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
