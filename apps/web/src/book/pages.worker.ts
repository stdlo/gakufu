// Draws the pages of books, off the page's thread: takes them from what a book
// came as and cleans them, draws them to be read, and makes a PDF of them. It
// is asked for one thing at a time, and ended now and then: Safari's engine
// holds several times the size of every canvas until the thread that drew on
// it is gone.

import {
  curveThrough,
  framedAround,
  INK_COLOURS,
  partsOf,
  placesOn,
  pointsOf,
  screensFor,
  shownOf,
  type Book,
  type BookPage,
  type Box,
  type PagesPiece,
  type Part,
  type Stroke,
  type Writing,
} from '@gakufu/pages'
import {
  cleanedPage,
  placeAsItCame,
  sixteenGrays,
  type Turn,
} from '@gakufu/pages/clean'
import { pngOf } from '@gakufu/pages/files'
import { inkOf, lightOf, printedPage } from '@gakufu/pages/lines'
import {
  pdfOf,
  type PdfLine,
  type PdfPage,
  type PdfPicture,
} from '@gakufu/pages/pdf'
import { isPdf } from '@gakufu/reader'
import {
  contextOf,
  faultOf,
  pictureOf,
  type PagePicture,
} from '@gakufu/reader/pdf'
import { MOST_PIXELS, type Change } from '@gakufu/reader/pdfPage'
import { PDF_PIECE, saveBytes } from './bookBytes.ts'
import {
  openCameAs,
  openStoredPdf,
  type BookKey,
  type CameAs,
} from './cameAs.ts'
import {
  hearNotHere,
  neededBytes,
  noteBrought,
  NotHere,
  type Brought,
  type Wanted,
} from './neededBytes.ts'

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
  // The same as a file, with the words the page holds as text.
  | { kind: 'picture'; book: BookKey; drawing: Drawing }
  // A page as it came, for a device that has not what it came as.
  | { kind: 'came'; book: BookKey; page: BookPage }
  // Makes a PDF of a piece, with what is written on its pages where that is
  // given.
  | {
      kind: 'export'
      book: Book & Pick<BookKey, 'isPictured'>
      piece: PagesPiece
      strokes?: Writing['strokes']
    }

export type Answer =
  | { kind: 'stored'; from: Book['from']; original: number; pages: number }
  | { kind: 'taken'; page: BookPage }
  | { kind: 'drawn'; picture: ImageBitmap }
  | { kind: 'pictured'; picture: PagePicture }
  | { kind: 'came'; picture: Blob }
  | { kind: 'exported'; pdf: Uint8Array<ArrayBuffer> }
  | { kind: 'refused'; refusal: Refusal }
  | { kind: 'failed'; why: string }

export type Refusal =
  | { kind: 'no picture' | 'locked' | 'damaged'; name: string }
  | { kind: 'no room' }
  | { kind: 'not here'; why: string }

// What the worker needs that is on another device, asked for amid an answer.
export type Bring = { kind: 'bring'; wanted: Wanted }

// `base` is the address of the app's `reader/`, which a worker can't tell.
export type ToPages = { ask: Ask; base: string } | { brought: Brought }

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
  const context = whiteCanvas(width, height)
  await source.paint(context, number, size, [1, 0, 0, 1, 0, 0])
  const came = takenOff(context)
  const cleaned = isPicture && cleanedPage(came, turn)
  if (!cleaned) {
    const music = printedPage(inkOf(lightOf(came)))
    return { number, width, height, frame, isPicture, ...music }
  }
  const { picture, cleaning } = cleaned
  const { buffer: bytes } = pngOf(await sixteenGrays(picture))
  await saveBytes(book.id, 'cleaned', number, { type: 'image/png', bytes })
  return {
    number,
    width: picture.width,
    height: picture.height,
    frame: { left: 0, top: 0, right: picture.width, bottom: picture.height },
    cleaned: { ...cleaning, bytes: bytes.byteLength },
    ...printedPage(inkOf(picture)),
  }
}

// How large a page is before it is turned.
function sizeAsItCame(page: BookPage): { width: number; height: number } {
  const { width, height, turn } = page.cleaned ?? { ...page, turn: 0 }
  return turn % 2 === 1 ? { width: height, height: width } : { width, height }
}

// A page as it came, as a picture: a scan as a JPEG, and print as a PNG, which
// is the smaller of the two for each.
async function asItCame(
  book: BookKey,
  page: BookPage,
  base: string,
): Promise<Blob> {
  const { width, height } = sizeAsItCame(page)
  const context = whiteCanvas(width, height)
  const source = await cameAs(book, base)
  await source.paint(
    context,
    page.number,
    { width, height },
    [1, 0, 0, 1, 0, 0],
  )
  const isScan = page.cleaned !== undefined || page.isPicture === true
  const picture = await context.canvas.convertToBlob(
    isScan ? { type: 'image/jpeg', quality: 0.92 } : { type: 'image/png' },
  )
  context.canvas.width = context.canvas.height = 0
  return picture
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
      await neededBytes(book.id, 'cleaned', number),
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
  const size = sizeAsItCame(page)
  const source = await cameAs(book, base)
  await source.paint(context, number, size, change)
  return context
}

// Some of a page as a file: a photo or a page in colour as a JPEG, and any other
// as a PNG, which loses nothing. The words of a page that was cleaned are left
// out, since it no longer stands as they do.
async function pictured(
  book: BookKey,
  drawing: Drawing,
  base: string,
): Promise<PagePicture> {
  const { page, box, width, asItWas } = drawing
  const { canvas } = await drawn(book, drawing, base)
  const source = await cameAs(book, base)
  const isPhoto = page.cleaned ? asItWas : book.from === 'photos'
  const picture = await pictureOf(
    canvas,
    isPhoto ? { type: 'image/jpeg', quality: 0.92 } : { type: 'image/png' },
  )
  if (page.cleaned) return picture
  const scale = width / (box.right - box.left)
  const words = await source.words(page.number, page)
  return {
    ...picture,
    words: words
      .filter(({ baseline }) => baseline >= box.top && baseline < box.bottom)
      .map((word) => ({
        ...word,
        left: (word.left - box.left) * scale,
        right: (word.right - box.left) * scale,
        baseline: (word.baseline - box.top) * scale,
        size: word.size * scale,
      })),
  }
}

// The pages of an exported PDF are as wide as a sheet of letter paper, in the
// PDF's own unit.
const SHEET_WIDTH = 612

// What is on a canvas as a picture for a PDF: the grays of a cleaned page or
// of print, which lose nothing, and a photo or a page in colour as a JPEG.
async function forPdf(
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
  book: Book & BookKey,
  { parts }: PagesPiece,
  base: string,
): Promise<boolean> {
  if (parts || book.from !== 'pdf' || book.isPictured) return false
  const isChanged = ({ cleaned, asItWas }: BookPage) =>
    cleaned && (!asItWas || cleaned.turn !== 0)
  if (book.pages.some(isChanged)) return false
  const { numPages } = await openStoredPdf(book, base)
  return (
    numPages === book.pages.length &&
    book.pages.every(({ number }, index) => number === index + 1)
  )
}

async function storedPdf(book: Book): Promise<Uint8Array<ArrayBuffer>> {
  const count = Math.ceil(book.original / PDF_PIECE)
  const pieces = Array.from({ length: count }, (_, at) =>
    neededBytes(book.id, 'pdf', at),
  )
  const all = new Blob(await Promise.all(pieces))
  return new Uint8Array(await all.arrayBuffer())
}

// What is written on a page, as lines on a sheet that has some of the page at
// a place on it.
function linesOn(
  sheet: { left: number; top: number; width: number },
  page: BookPage,
  box: Box,
  strokes: readonly Stroke[],
): PdfLine[] {
  const places = placesOn(page, page.asItWas === true)
  const scale = sheet.width / (box.right - box.left)
  const across = (x: number) => sheet.left + (x - box.left) * scale
  const down = (y: number) => sheet.top + (y - box.top) * scale
  const within = {
    left: sheet.left,
    top: sheet.top,
    right: across(box.right),
    bottom: down(box.bottom),
  }
  return strokes.flatMap((stroke) => {
    const curve = curveThrough(
      pointsOf(stroke, places).map(({ x, y }) => ({
        x: across(x),
        y: down(y),
      })),
    )
    const colour = INK_COLOURS[stroke.ink].light
    const width = stroke.width * places.width * scale
    return curve ? [{ curve, width, colour, within }] : []
  })
}

// A piece as a PDF: what it came as where that is just what is shown, and
// otherwise its parts as they are shown, under each other on pages of one size.
async function exported(
  book: Book & BookKey,
  piece: PagesPiece,
  strokes: Writing['strokes'] | undefined,
  base: string,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!strokes && (await isAsItCame(book, piece, base))) return storedPdf(book)
  const shown = partsOf(piece, book).flatMap((part: Part) => {
    const page = book.pages[part.page]
    if (!page) return []
    const written = strokes?.get(page.number) ?? []
    const around = framedAround(page, written)
    return [{ page: around, box: shownOf(part, around), written }]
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
    const lines: PdfPage['lines'] = []
    for (const { part, left, top, width, height } of screen) {
      const one = shown[part]
      if (!one) continue
      const { page, box, written } = one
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
      const picture = await forPdf(context)
      pictures.push({ picture, left, top, width, height })
      lines.push(...linesOn({ left, top, width }, page, box, written))
    }
    pages.push({ ...sheet, pictures, lines })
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
    case 'picture':
      return {
        kind: 'pictured',
        picture: await pictured(ask.book, ask.drawing, base),
      }
    case 'came':
      return {
        kind: 'came',
        picture: await asItCame(ask.book, ask.page, base),
      }
    case 'export':
      return {
        kind: 'exported',
        pdf: await exported(ask.book, ask.piece, ask.strokes, base),
      }
  }
}

function refusalIn(error: unknown): Refusal | undefined {
  if (error instanceof Refused) return error.refusal
  if (error instanceof NotHere) return { kind: 'not here', why: error.message }
  const isFull =
    error instanceof DOMException && error.name === 'QuotaExceededError'
  return isFull ? { kind: 'no room' } : undefined
}

// What goes over to the page whole, and is not copied.
function handedOver(answer: Answer): Transferable[] {
  if (answer.kind === 'drawn') return [answer.picture]
  return answer.kind === 'exported' ? [answer.pdf.buffer] : []
}

// Answers, or fails once something it needs is not here.
async function answered(ask: Ask, base: string): Promise<Answer> {
  const notHere = new Promise<never>((_, reject) => hearNotHere(reject))
  try {
    return await Promise.race([answerTo(ask, base), notHere])
  } catch (error) {
    // A PDF that lacks a part of itself is opened again the next time.
    if (error instanceof NotHere) open = undefined
    throw error
  }
}

addEventListener('message', ({ data }: MessageEvent<ToPages>) => {
  if ('brought' in data) {
    noteBrought(data.brought)
    return
  }
  answered(data.ask, data.base).then(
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
