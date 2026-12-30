// Draws the pages that are to be read, once, and is then ended. It is a
// worker of its own for that end: Safari's engine holds several times the
// size of a page for each canvas until the thread that drew on it is gone.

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
import { ReadRefused, type Refusal } from './refused.ts'

export type ToDrawing = {
  // One PDF, or photos of the pages in their order.
  files: File[]
  // Which pages, as typed.
  typed: string
  // The address of the app's `reader/`.
  base: string
}

export type FromDrawing =
  | { kind: 'drawn'; pages: PagePicture[] }
  | { kind: 'refused'; refusal: Refusal }
  | { kind: 'failed'; why: string }

// A photo as the reader takes it: upright, and no larger than a canvas
// may be.
async function photoPage(file: File): Promise<PagePicture> {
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
  return pictureOf(canvas, { type: 'image/jpeg', quality: 0.92 })
}

async function pdfIn(file: File, base: string): Promise<Pdf> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  return openPdf(bytes, base).catch((error: unknown) => {
    const kind = faultOf(error)
    throw kind ? new ReadRefused({ kind, name: file.name }) : error
  })
}

// The pages of what was chosen, one PDF or photos in their order: how
// many there are, and each as a picture.
async function pagesOf(files: File[], base: string): Promise<Pdf> {
  const [first] = files
  if (first && isPdf(first)) return pdfIn(first, base)
  return {
    pages: files.length,
    draw: (page) => {
      const file = files[page - 1]
      if (!file) throw new Error(`There is no photo ${page}`)
      return photoPage(file)
    },
  }
}

async function draw({ files, typed, base }: ToDrawing): Promise<PagePicture[]> {
  const source = await pagesOf(files, base)
  const numbers = pagesIn(typed, source.pages)
  if (!numbers) {
    throw new ReadRefused({ kind: 'no such pages', count: source.pages })
  }
  const pages: PagePicture[] = []
  // One after another: a phone has no room for several canvases.
  for (const number of numbers) pages.push(await source.draw(number))
  return pages
}

function tell(message: FromDrawing): void {
  postMessage(message)
}

addEventListener('message', ({ data }: MessageEvent<ToDrawing>) => {
  draw(data).then(
    (pages) => tell({ kind: 'drawn', pages }),
    (error: unknown) =>
      tell(
        error instanceof ReadRefused
          ? { kind: 'refused', refusal: error.refusal }
          : { kind: 'failed', why: String(error) },
      ),
  )
})
