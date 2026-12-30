// Reads the music of a PDF, or of photos of its pages, on the thread this
// is called on, which is a worker's.

import type { FromDrawing, ToDrawing } from './drawPages.worker.ts'
import DrawingWorker from './drawPages.worker.ts?worker'
import { NotFetched } from './fetched.ts'
import { startHomr } from './homr.ts'
import type { PageRead } from './layout.ts'
import type { PagePicture } from './pdf.ts'
import { ReadRefused } from './refused.ts'

export { NotFetched } from './fetched.ts'
export { ReadRefused, type Refusal } from './refused.ts'

export type ReadProgress =
  // What reads music is being fetched and started: how much of the fetching
  // is done, from 0 to 1. A part of it is fetched before the staves are found,
  // and the rest after.
  | { kind: 'fetching'; share: number }
  // The page whose staves are being found, counted among those that are to
  // be read. Every page is taken through this before the first is read.
  | { kind: 'finding'; page: number; of: number }
  // The page that is being read, counted among those that are to be, and
  // how many of its staves are read.
  | { kind: 'reading'; page: number; of: number; staves: number }

export type ReadPages = {
  musicXml: string
  // Each page that was read, in order: the picture the music was read
  // from, and what homr says of where its measures are on it.
  pages: (PagePicture & PageRead)[]
}

// The pages to read as pictures, drawn by a worker that ends once they are.
async function drawn(message: ToDrawing): Promise<PagePicture[]> {
  const worker = new DrawingWorker()
  const answer = new Promise<FromDrawing>((resolve, reject) => {
    worker.addEventListener('message', ({ data }) => resolve(data))
    worker.addEventListener('error', () =>
      reject(new NotFetched('What draws the pages could not be started')),
    )
  })
  worker.postMessage(message)
  const told = await answer.finally(() => worker.terminate())
  if (told.kind === 'refused') throw new ReadRefused(told.refusal)
  if (told.kind === 'failed') throw new Error(told.why)
  return told.pages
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
  let fetched = 0
  const starting = startHomr(base, {
    onFetched: (share) => {
      fetched = share
      onProgress({ kind: 'fetching', share })
    },
    onStaff: () => {
      reading = { ...reading, staves: reading.staves + 1 }
      onProgress({ kind: 'reading', ...reading })
    },
  })
  // What is wrong with the files is said first, and the fetching is left
  // to end by itself.
  starting.catch(() => undefined)
  const pictures = await drawn({ files, typed, base })
  const homr = await starting

  const of = pictures.length
  const found: { page: PagePicture; hasStaves: boolean }[] = []
  for (const [index, page] of pictures.entries()) {
    onProgress({ kind: 'finding', page: index + 1, of })
    const picture = new Uint8Array(await page.picture.arrayBuffer())
    const kind = page.picture.type === 'image/png' ? 'png' : 'jpg'
    found.push({ page, hasStaves: homr.findStaves(picture, kind) })
  }
  if (!found.some(({ hasStaves }) => hasStaves)) {
    throw new ReadRefused({ kind: 'no music' })
  }
  onProgress({ kind: 'fetching', share: fetched })
  await homr.startReading()

  const pages = found.map(({ page, hasStaves }, index) => {
    if (!hasStaves) return { ...page, reading: { systems: [], measures: [] } }
    reading = { page: index + 1, of, staves: 0 }
    onProgress({ kind: 'reading', ...reading })
    return { ...page, reading: homr.readPage() }
  })
  return { musicXml: homr.score(), pages }
}
