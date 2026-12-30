// Draws the pages of books, off the page's thread: takes them from what a book
// came as and cleans them, draws them to be read, and makes a PDF of them. It
// is asked for one thing at a time, and ended now and then: Safari's engine
// holds several times the size of every canvas until the thread that drew on
// it is gone.

import {
  partsOf,
  screensFor,
  shownOf,
  type Book,
  type BookPage,
  type Box,
  type PagesPiece,
  type Part,
} from '@gakufu/pages'
import {
  cleanedPage,
  placeAsItCame,
  sixteenGrays,
  type Turn,
} from '@gakufu/pages/clean'
import { pngOf } from '@gakufu/pages/files'
import { pdfOf, type PdfPage, type PdfPicture } from '@gakufu/pages/pdf'
import { isPdf } from '@gakufu/reader'
import { contextOf, faultOf, MOST_PIXELS } from '@gakufu/reader/pdf'
import { loadBytes, PDF_PIECE, saveBytes } from './bookBytes.ts'
import {
  openCameAs,
  openStoredPdf,
  type BookKey,
  type CameAs,
  type Change,
} from './cameAs.ts'

// Some of a page, to be drawn that many pixels large.
export type Drawing = {
  page: BookPage
  box: Box
  width: number
  height: number
  // Drawn as it came, and not cleaned.
  asItWas: boolean
}

export type Ask =
  // Stores what a book is made from: one PDF, or photos of its pages.
  | { kind: 'store'; book: string; files: File[] }
  // Takes one page of a book that is stored, cleaned where it is a scan or a
  // photo, and turned as it is told to be, or else as its music says.
  | { kind: 'take'; book: BookKey; number: number; turn?: Turn }
  | { kind: 'draw'; book: BookKey; drawing: Drawing }
  // Looks for the empty paper between the lines of a page.
  | { kind: 'look'; book: BookKey; page: BookPage }
  | { kind: 'export'; book: Book; piece: PagesPiece }

export type Answer =
  | { kind: 'stored'; from: Book['from']; original: number; pages: number }
  | { kind: 'taken'; page: BookPage }
  | { kind: 'drawn'; picture: ImageBitmap }
  // For each row of the page, made that many rows high, whether it is empty.
  | { kind: 'looked'; isEmpty: boolean[] }
  | { kind: 'exported'; pdf: Uint8Array<ArrayBuffer> }
  | { kind: 'refused'; refusal: Refusal }
  | { kind: 'failed'; why: string }

export type Refusal =
  | { kind: 'no picture' | 'locked' | 'damaged'; name: string }
  | { kind: 'no room' }

// `base` is the address of the app's `reader/`, which a worker can't tell.
export type ToPages = { ask: Ask; base: string }

class Refused extends Error {
  readonly refusal: Refusal

  constructor(refusal: Refusal) {
    super(refusal.kind)
    this.refusal = refusal
  }
}

// The book that is open, since one asks for many pages of the same.
let open: { id: string; cameAs: Promise<CameAs> } | undefined

function cameAs(book: BookKey, base: string): Promise<CameAs> {
  if (open?.id !== book.id)
    open = { id: book.id, cameAs: openCameAs(book, base) }
  return open.cameAs
}

function whiteCanvas(
  width: number,
  height: number,
): OffscreenCanvasRenderingContext2D {
  const context = contextOf(new OffscreenCanvas(width, height))
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  return context
}

// What is on a canvas, which is then emptied: it would last until the browser
// next tidies up.
function takenOff({ canvas }: OffscreenCanvasRenderingContext2D): ImageData {
  const { width, height } = canvas
  const taken = contextOf(canvas).getImageData(0, 0, width, height)
  canvas.width = canvas.height = 0
  return taken
}

async function storePdf(
  book: string,
  file: File,
  base: string,
): Promise<Answer> {
  for (let at = 0; at * PDF_PIECE < file.size; at += 1) {
    const piece = file.slice(at * PDF_PIECE, (at + 1) * PDF_PIECE)
    const bytes = await piece.arrayBuffer()
    await saveBytes(book, 'pdf', at, { type: 'application/pdf', bytes })
  }
  const key: BookKey = { id: book, from: 'pdf', original: file.size }
  const pdf = await openStoredPdf(key, base).catch((error: unknown) => {
    const kind = faultOf(error)
    throw kind ? new Refused({ kind, name: file.name }) : error
  })
  const { from, original } = key
  return { kind: 'stored', from, original, pages: pdf.numPages }
}

async function store(
  book: string,
  files: File[],
  base: string,
): Promise<Answer> {
  const [first] = files
  if (first && isPdf(first)) return storePdf(book, first, base)
  let original = 0
  for (const [index, file] of files.entries()) {
    const picture = await createImageBitmap(file).catch(() => {
      throw new Refused({ kind: 'no picture', name: file.name })
    })
    picture.close()
    const bytes = await file.arrayBuffer()
    await saveBytes(book, 'photo', index + 1, { type: file.type, bytes })
    original += file.size
  }
  return { kind: 'stored', from: 'photos', original, pages: files.length }
}

async function take(
  book: BookKey,
  number: number,
  turn: Turn | undefined,
  base: string,
): Promise<BookPage> {
  const source = await cameAs(book, base)
  const { isPicture, ...size } = await source.look(number)
  const { width, height } = size
  const frame = { left: 0, top: 0, right: width, bottom: height }
  const asItCame = { number, width, height, frame }
  if (!isPicture) return asItCame
  const context = whiteCanvas(width, height)
  await source.paint(context, number, size, [1, 0, 0, 1, 0, 0])
  const cleaned = cleanedPage(takenOff(context), turn)
  if (!cleaned) return asItCame
  const { picture, cleaning } = cleaned
  const { buffer: bytes } = pngOf(await sixteenGrays(picture))
  await saveBytes(book.id, 'cleaned', number, { type: 'image/png', bytes })
  return {
    number,
    width: picture.width,
    height: picture.height,
    frame: { left: 0, top: 0, right: picture.width, bottom: picture.height },
    cleaned: { ...cleaning, bytes: bytes.byteLength },
  }
}

// Draws some of a page. A page as it was before it was cleaned is held as
// straight as the cleaned one, so that each of its marks is in the same place.
async function drawn(
  book: BookKey,
  { page, box, width, height, asItWas }: Drawing,
  base: string,
): Promise<OffscreenCanvasRenderingContext2D> {
  const context = whiteCanvas(width, height)
  const scale = width / (box.right - box.left)
  const place = new DOMMatrix([
    scale,
    0,
    0,
    scale,
    -box.left * scale,
    -box.top * scale,
  ])
  const { number, cleaned } = page
  if (cleaned && !asItWas) {
    const picture = await createImageBitmap(
      await loadBytes(book.id, 'cleaned', number),
    )
    context.imageSmoothingQuality = 'high'
    context.setTransform(place)
    context.drawImage(picture, 0, 0, page.width, page.height)
    context.resetTransform()
    picture.close()
    return context
  }
  if (cleaned)
    place.multiplySelf(new DOMMatrix(placeAsItCame(cleaned)).inverse())
  const { a, b, c, d, e, f } = place
  const change: Change = [a, b, c, d, e, f]
  const isTurned = cleaned !== undefined && cleaned.turn % 2 === 1
  const size = cleaned
    ? {
        width: isTurned ? cleaned.height : cleaned.width,
        height: isTurned ? cleaned.width : cleaned.height,
      }
    : page
  const source = await cameAs(book, base)
  await source.paint(context, number, size, change)
  return context
}

// A page is looked at for empty paper made this many pixels high: a line of
// music is then some thirty, and the least gap that is one is four.
const LOOKED_AT = 1000
// Lighter than this is paper.
const LIGHT = 200

async function look(
  book: BookKey,
  page: BookPage,
  base: string,
): Promise<boolean[]> {
  const { frame, width, height } = page
  const box = { ...frame, top: 0, bottom: height }
  const wide = Math.round((LOOKED_AT / height) * (frame.right - frame.left))
  const drawing = { page, box, width: Math.min(wide, width), height: LOOKED_AT }
  const context = await drawn(book, { ...drawing, asItWas: false }, base)
  const { data } = takenOff(context)
  const rowBytes = drawing.width * 4
  return Array.from({ length: LOOKED_AT }, (_, row) =>
    data
      .subarray(row * rowBytes, (row + 1) * rowBytes)
      .every((light) => light >= LIGHT),
  )
}

// The pages of an exported PDF are as wide as a sheet of letter paper, in the
// PDF's own unit.
const SHEET_WIDTH = 612

// What is on a canvas as a picture for a PDF: the grays of a cleaned page or
// of print, which lose nothing, and a photo or a page in colour as a JPEG.
async function pictureOf(
  context: OffscreenCanvasRenderingContext2D,
): Promise<PdfPicture> {
  const { canvas } = context
  const { width, height } = canvas
  const { data } = context.getImageData(0, 0, width, height)
  const gray = new Uint8Array(width * height)
  let hasColour = false
  for (let at = 0; at < gray.length; at += 1) {
    const [red, green, blue] = [
      data[at * 4] ?? 0,
      data[at * 4 + 1] ?? 0,
      data[at * 4 + 2] ?? 0,
    ]
    gray[at] = green
    hasColour ||= red !== green || blue !== green
  }
  const jpeg = hasColour
    ? await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })
    : undefined
  canvas.width = canvas.height = 0
  return jpeg
    ? { width, height, jpeg: new Uint8Array(await jpeg.arrayBuffer()) }
    : sixteenGrays({ width, height, data: gray })
}

// Whether a piece is its PDF just as it came, print and every page of it.
async function isAsItCame(
  book: Book,
  { parts }: PagesPiece,
  base: string,
): Promise<boolean> {
  if (parts || book.from !== 'pdf') return false
  if (book.pages.some(({ cleaned, asItWas }) => cleaned && !asItWas)) {
    return false
  }
  const { numPages } = await openStoredPdf(book, base)
  return (
    numPages === book.pages.length &&
    book.pages.every(({ number }, index) => number === index + 1)
  )
}

async function storedPdf(book: Book): Promise<Uint8Array<ArrayBuffer>> {
  const count = Math.ceil(book.original / PDF_PIECE)
  const pieces = Array.from({ length: count }, (_, at) =>
    loadBytes(book.id, 'pdf', at),
  )
  const all = new Blob(await Promise.all(pieces))
  return new Uint8Array(await all.arrayBuffer())
}

// A piece as a PDF: what it came as where that is just what is shown, and
// otherwise its parts as they are shown, under each other on pages of one size.
async function exported(
  book: Book,
  piece: PagesPiece,
  base: string,
): Promise<Uint8Array<ArrayBuffer>> {
  if (await isAsItCame(book, piece, base)) return storedPdf(book)
  const shown = partsOf(piece, book).flatMap((part: Part) => {
    const page = book.pages[part.page]
    return page ? [{ page, box: shownOf(part, page) }] : []
  })
  const highs = shown.map(
    ({ box }) => (box.bottom - box.top) / (box.right - box.left),
  )
  const highest = Math.max(
    ...shown.map(
      ({ page: { frame } }) =>
        (frame.bottom - frame.top) / (frame.right - frame.left),
    ),
  )
  const sheet = { width: SHEET_WIDTH, height: SHEET_WIDTH * highest }
  const pages: PdfPage[] = []
  for (const screen of screensFor(highs, sheet)) {
    const pictures: PdfPage['pictures'] = []
    for (const { part, left, top, width, height } of screen) {
      const one = shown[part]
      if (!one) continue
      const { page, box } = one
      const [wide, high] = [box.right - box.left, box.bottom - box.top]
      const scale = Math.min(1, Math.sqrt(MOST_PIXELS / (wide * high)))
      const context = await drawn(
        book,
        {
          page,
          box,
          width: Math.round(wide * scale),
          height: Math.round(high * scale),
          asItWas: page.asItWas === true,
        },
        base,
      )
      const picture = await pictureOf(context)
      pictures.push({ picture, left, top, width, height })
    }
    pages.push({ ...sheet, pictures })
  }
  return pdfOf(piece.title, pages)
}

async function answerTo(ask: Ask, base: string): Promise<Answer> {
  switch (ask.kind) {
    case 'store':
      return store(ask.book, ask.files, base)
    case 'take':
      return {
        kind: 'taken',
        page: await take(ask.book, ask.number, ask.turn, base),
      }
    case 'draw': {
      const { canvas } = await drawn(ask.book, ask.drawing, base)
      return { kind: 'drawn', picture: canvas.transferToImageBitmap() }
    }
    case 'look':
      return { kind: 'looked', isEmpty: await look(ask.book, ask.page, base) }
    case 'export':
      return {
        kind: 'exported',
        pdf: await exported(ask.book, ask.piece, base),
      }
  }
}

function refusalIn(error: unknown): Refusal | undefined {
  if (error instanceof Refused) return error.refusal
  const isFull =
    error instanceof DOMException && error.name === 'QuotaExceededError'
  return isFull ? { kind: 'no room' } : undefined
}

// What goes over to the page whole, and is not copied.
function handedOver(answer: Answer): Transferable[] {
  if (answer.kind === 'drawn') return [answer.picture]
  return answer.kind === 'exported' ? [answer.pdf.buffer] : []
}

addEventListener('message', ({ data }: MessageEvent<ToPages>) => {
  answerTo(data.ask, data.base).then(
    (answer) => postMessage(answer, { transfer: handedOver(answer) }),
    (error: unknown) => {
      const refusal = refusalIn(error)
      const answer: Answer = refusal
        ? { kind: 'refused', refusal }
        : { kind: 'failed', why: String(error) }
      postMessage(answer)
    },
  )
})
