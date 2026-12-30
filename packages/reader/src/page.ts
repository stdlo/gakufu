// Reads the music of a PDF, or of photos of its pages, on the thread this
// is called on, which is a worker's.

import type { FromDrawing, ToDrawing } from './drawPages.worker.ts'
import DrawingWorker from './drawPages.worker.ts?worker'
import { startHomr } from './homr.ts'
import type { PageRead } from './layout.ts'
import type { PagePicture } from './pdf.ts'
import { ReadRefused } from './refused.ts'

export { ReadRefused, type Refusal } from './refused.ts'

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

// The pages to read as pictures, drawn by a worker that ends once they are.
async function drawn(message: ToDrawing): Promise<PagePicture[]> {
  const worker = new DrawingWorker()
  const answer = new Promise<FromDrawing>((resolve, reject) => {
    worker.addEventListener('message', ({ data }) => resolve(data))
    worker.addEventListener('error', () =>
      reject(new Error('What draws the pages could not be started')),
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
  const pictures = await drawn({ files, typed, base })
  const homr = await starting

  const pages: ReadPages['pages'] = []
  let withMusic = 0
  for (const [index, page] of pictures.entries()) {
    reading = { page: index + 1, of: pictures.length, staves: 0 }
    onProgress({ kind: 'reading', ...reading })
    const picture = new Uint8Array(await page.picture.arrayBuffer())
    const kind = page.picture.type === 'image/png' ? 'png' : 'jpg'
    const found = await homr.readPage(picture, kind)
    if (found) withMusic += 1
    pages.push({ ...page, reading: found ?? { systems: [], measures: [] } })
  }
  if (withMusic === 0) throw new ReadRefused({ kind: 'no music' })
  return { musicXml: homr.score(), pages }
}
