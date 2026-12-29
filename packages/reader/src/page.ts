// Reads the music of a PDF, or of photos of its pages, on the thread this
// is called on, which is a worker's.

import { startHomr } from './homr.ts'
import { isPdf } from './isPdf.ts'
import type { PageRead } from './layout.ts'
import { pagesIn } from './pageRange.ts'
import {
  contextOf,
  faultOf,
  MOST_PIXELS,
  openPdf,
  type Pdf,
  type PagePicture,
} from './pdf.ts'

export type ReadProgress =
  // What reads music is being fetched and started: how much of the fetching
  // is done, from 0 to 1.
  | { kind: 'fetching'; share: number }
  // The page that is being read, counted among those that are to be, and
  // how many of its staves are read.
  | { kind: 'reading'; page: number; of: number; staves: number }

export type ReadPages = {
  musicXml: string
  // Each page that was read, in order: the picture the music was read
  // from, and what homr says of where its measures are on it.
  pages: (PagePicture & PageRead)[]
}

// Why nothing was read, when the cause is the files or what was typed.
export type Refusal =
  | { kind: 'no such pages'; count: number }
  | { kind: 'no picture'; name: string }
  | { kind: 'locked'; name: string }
  | { kind: 'damaged'; name: string }
  | { kind: 'no music' }

export class ReadRefused extends Error {
  refusal: Refusal

  constructor(refusal: Refusal) {
    super(refusal.kind)
    this.refusal = refusal
  }
}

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
  return {
    picture: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 }),
    width: canvas.width,
    height: canvas.height,
  }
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
async function pagesOf(
  files: File[],
  base: string,
): Promise<{ count: number; draw: (page: number) => Promise<PagePicture> }> {
  const [first] = files
  if (first && isPdf(first)) {
    const pdf = await pdfIn(first, base)
    return { count: pdf.pages, draw: pdf.draw }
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

// `files` is one PDF, or photos; `typed` says which pages; `base` is the
// address of the app's `reader/`.
export async function readFiles(
  files: File[],
  typed: string,
  base: string,
  onProgress: (progress: ReadProgress) => void,
): Promise<ReadPages> {
  onProgress({ kind: 'fetching', share: 0 })
  let reading = { page: 0, of: 0, staves: 0 }
  const starting = startHomr(base, {
    onFetched: (share) => onProgress({ kind: 'fetching', share }),
    onStaff: () => {
      reading = { ...reading, staves: reading.staves + 1 }
      onProgress({ kind: 'reading', ...reading })
    },
  })
  // What is wrong with the files is said first, and the fetching is left
  // to end by itself.
  starting.catch(() => undefined)
  const source = await pagesOf(files, base)
  const numbers = pagesIn(typed, source.count)
  if (!numbers)
    throw new ReadRefused({ kind: 'no such pages', count: source.count })
  const homr = await starting

  const pages: ReadPages['pages'] = []
  let withMusic = 0
  for (const [index, number] of numbers.entries()) {
    reading = { page: index + 1, of: numbers.length, staves: 0 }
    onProgress({ kind: 'reading', ...reading })
    const page = await source.draw(number)
    const picture = new Uint8Array(await page.picture.arrayBuffer())
    const kind = page.picture.type === 'image/png' ? 'png' : 'jpg'
    const found = await homr.readPage(picture, kind)
    if (found) withMusic += 1
    pages.push({ ...page, reading: found ?? { systems: [], measures: [] } })
  }
  if (withMusic === 0) throw new ReadRefused({ kind: 'no music' })
  return { musicXml: homr.score(), pages }
}
