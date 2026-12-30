// Draws pages, a few at a time, or cuts parts out of drawn ones, once, and is
// then ended. It is a worker of its own for that end: Safari's engine holds
// several times the size of a page for each canvas until the thread that drew
// on it is gone.

import { inkOf } from './ink.ts'
import { isPdf } from './isPdf.ts'
import { pagesIn } from './pageRange.ts'
import {
  contextOf,
  faultOf,
  MOST_PIXELS,
  openPdf,
  type Pdf,
  type PagePicture,
  pictureOf,
} from './pdf.ts'
import { printedPage, type PrintedLine } from './printedLines.ts'
import { ReadRefused, type Refusal } from './refused.ts'
import type { Word } from './words.ts'

// Files whose pages are to be drawn.
export type Chosen = {
  // One PDF, or photos of the pages in their order.
  files: File[]
  // Which pages, as typed.
  typed: string
  // The address of the app's `reader/`.
  base: string
}

// A page with the lines of music found on it.
export type DrawnPage = PagePicture & { lines: PrintedLine[] }

// The part of a page between two heights, in the pixels of its picture.
export type PagePart = { page: PagePicture; top: number; bottom: number }

export type ToDrawing =
  // `from` and `to` count among the pages that were typed.
  | { kind: 'draw'; chosen: Chosen; from: number; to: number }
  | { kind: 'cut'; parts: PagePart[] }

export type FromDrawing =
  // A page is drawn, of so many that were typed.
  | { kind: 'page'; page: DrawnPage; of: number }
  | { kind: 'part'; page: PagePicture }
  | { kind: 'finished' }
  | { kind: 'refused'; refusal: Refusal }
  | { kind: 'failed'; why: string }

type Drawn = {
  canvas: OffscreenCanvas
  toFile: ImageEncodeOptions
  words?: Word[]
}

const AS_PNG: ImageEncodeOptions = { type: 'image/png' }
const AS_JPEG: ImageEncodeOptions = { type: 'image/jpeg', quality: 0.92 }

// A photo as the reader takes it: upright, and no larger than a canvas
// may be.
async function photoPage(file: File): Promise<Drawn> {
  const photo = await createImageBitmap(file).catch(() => {
    throw new ReadRefused({ kind: 'no picture', name: file.name })
  })
  const scale = Math.min(
    1,
    Math.sqrt(MOST_PIXELS / (photo.width * photo.height)),
  )
  const canvas = new OffscreenCanvas(
    Math.round(photo.width * scale),
    Math.round(photo.height * scale),
  )
  contextOf(canvas).drawImage(photo, 0, 0, canvas.width, canvas.height)
  photo.close()
  return { canvas, toFile: AS_JPEG }
}

async function pdfIn(file: File, base: string): Promise<Pdf> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  return openPdf(bytes, base).catch((error: unknown) => {
    const kind = faultOf(error)
    throw kind ? new ReadRefused({ kind, name: file.name }) : error
  })
}

// The pages of what was chosen, one PDF or photos in their order: how
// many there are, and what draws each.
async function pagesOf(
  files: File[],
  base: string,
): Promise<{ count: number; draw: (page: number) => Promise<Drawn> }> {
  const [first] = files
  if (first && isPdf(first)) {
    const pdf = await pdfIn(first, base)
    return {
      count: pdf.pages,
      draw: async (page) => ({ ...(await pdf.draw(page)), toFile: AS_PNG }),
    }
  }
  return {
    count: files.length,
    draw: (page) => {
      const file = files[page - 1]
      if (!file) throw new Error(`There is no photo ${page}`)
      return photoPage(file)
    },
  }
}

function linesOn(canvas: OffscreenCanvas): PrintedLine[] {
  const { width, height } = canvas
  const { data } = contextOf(canvas).getImageData(0, 0, width, height)
  return printedPage(inkOf(data, width, height)).lines
}

async function draw({ files, typed, base }: Chosen, from: number, to: number) {
  const source = await pagesOf(files, base)
  const numbers = pagesIn(typed, source.count)
  if (!numbers) {
    throw new ReadRefused({ kind: 'no such pages', count: source.count })
  }
  // One after another: a phone has no room for several canvases.
  for (const number of numbers.slice(from, to)) {
    const { canvas, toFile, words } = await source.draw(number)
    const lines = linesOn(canvas)
    const page = { ...(await pictureOf(canvas, toFile)), words, lines }
    tell({ kind: 'page', page, of: numbers.length })
  }
}

async function cut(parts: PagePart[]) {
  for (const { page, top, bottom } of parts) {
    const picture = await createImageBitmap(page.picture)
    const canvas = new OffscreenCanvas(page.width, bottom - top)
    contextOf(canvas).drawImage(picture, 0, -top)
    picture.close()
    const words = page.words
      ?.filter(({ baseline }) => baseline >= top && baseline < bottom)
      .map((word) => ({ ...word, baseline: word.baseline - top }))
    const isPhoto = page.picture.type === 'image/jpeg'
    const toFile = isPhoto ? AS_JPEG : AS_PNG
    tell({
      kind: 'part',
      page: { ...(await pictureOf(canvas, toFile)), words },
    })
  }
}

function tell(message: FromDrawing): void {
  postMessage(message)
}

addEventListener('message', ({ data }: MessageEvent<ToDrawing>) => {
  const work =
    data.kind === 'draw'
      ? draw(data.chosen, data.from, data.to)
      : cut(data.parts)
  work.then(
    () => tell({ kind: 'finished' }),
    (error: unknown) =>
      tell(
        error instanceof ReadRefused
          ? { kind: 'refused', refusal: error.refusal }
          : { kind: 'failed', why: String(error) },
      ),
  )
})
