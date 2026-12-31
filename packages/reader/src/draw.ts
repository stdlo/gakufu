// The pages of a PDF or of photos as pictures, with the lines of music on
// each, made by workers that end once they are.

import type {
  Chosen,
  DrawnPage,
  FromDrawing,
  ToDrawing,
} from './drawPages.worker.ts'
import DrawingWorker from './drawPages.worker.ts?worker'
import { NotFetched } from './fetched.ts'
import { ReadRefused } from './refused.ts'

export type { Chosen, DrawnPage } from './drawPages.worker.ts'
export type { PagePicture } from './pdfPage.ts'
export { NotFetched } from './fetched.ts'
export { ReadRefused, type Refusal } from './refused.ts'

// How many pages one worker draws: Safari's engine keeps what each took until
// the worker ends, and a book has many.
const PAGES_A_WORKER = 4

// Has a worker draw a few pages, and hears what it tells until it has finished.
// Aborted, it ends at once and the promise never settles.
function work(
  message: ToDrawing,
  signal: AbortSignal,
  hear: (told: FromDrawing) => void,
): Promise<void> {
  const worker = new DrawingWorker()
  const end = () => worker.terminate()
  signal.addEventListener('abort', end)
  return new Promise<void>((resolve, reject) => {
    worker.addEventListener(
      'message',
      ({ data }: MessageEvent<FromDrawing>) => {
        if (data.kind === 'finished') resolve()
        else if (data.kind === 'refused') reject(new ReadRefused(data.refusal))
        else if (data.kind === 'failed') reject(new Error(data.why))
        else hear(data)
      },
      { signal },
    )
    worker.addEventListener(
      'error',
      // Its script could not be fetched, or, once one like it has drawn, it
      // broke in a way it could not tell of, as for want of memory.
      () =>
        reject(
          message.from === 0
            ? new NotFetched('What draws the pages could not be started')
            : new Error('What draws the pages broke'),
        ),
      { signal },
    )
    worker.postMessage(message)
  }).finally(() => {
    end()
    signal.removeEventListener('abort', end)
  })
}

// Draws the pages that were chosen, or the first of them until those drawn are
// `enough`, and tells of each how many there are to be. Fails with a
// `ReadRefused` where the files or what was typed is wrong.
export async function drawPages(
  chosen: Chosen,
  signal: AbortSignal,
  onPage: (drawn: number, of: number) => void,
  enough: (pages: DrawnPage[]) => boolean,
): Promise<DrawnPage[]> {
  const pages: DrawnPage[] = []
  let count = Infinity
  while (pages.length < count && !enough(pages)) {
    const from = pages.length
    const to = from + PAGES_A_WORKER
    await work({ chosen, from, to }, signal, (told) => {
      if (told.kind !== 'page') return
      pages.push(told.page)
      count = told.of
      onPage(pages.length, count)
    })
    if (pages.length === from) throw new Error('No page was drawn')
  }
  return pages
}
