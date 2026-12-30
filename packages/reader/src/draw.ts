// The pages of a PDF or of photos as pictures, with the lines of music on
// each, and parts cut out of them, made by workers that end once they are.

import type {
  Chosen,
  DrawnPage,
  FromDrawing,
  PagePart,
  ToDrawing,
} from './drawPages.worker.ts'
import DrawingWorker from './drawPages.worker.ts?worker'
import type { PagePicture } from './pdf.ts'
import { ReadRefused } from './refused.ts'

export type { Chosen, DrawnPage, PagePart } from './drawPages.worker.ts'
export type { PagePicture } from './pdf.ts'
export type { PrintedLine } from './printedLines.ts'
export { ReadRefused, type Refusal } from './refused.ts'

// How many pages one worker draws: Safari's engine keeps what each took until
// the worker ends, and a book has many.
const PAGES_A_WORKER = 4

// Has a worker do one thing, and hears what it tells until it has finished.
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
      () => reject(new Error('What draws the pages could not be started')),
      { signal },
    )
    worker.postMessage(message)
  }).finally(() => {
    end()
    signal.removeEventListener('abort', end)
  })
}

// Draws the pages that were chosen, and tells of each how many there are to
// be. Fails with a `ReadRefused` where the files or what was typed is wrong.
export async function drawPages(
  chosen: Chosen,
  signal: AbortSignal,
  onPage: (drawn: number, of: number) => void,
): Promise<DrawnPage[]> {
  const pages: DrawnPage[] = []
  let count = Infinity
  while (pages.length < count) {
    const from = pages.length
    const to = from + PAGES_A_WORKER
    await work({ kind: 'draw', chosen, from, to }, signal, (told) => {
      if (told.kind !== 'page') return
      pages.push(told.page)
      count = told.of
      onPage(pages.length, count)
    })
    if (pages.length === from) throw new Error('No page was drawn')
  }
  return pages
}

// Cuts parts out of drawn pages, each as a page of its own.
export async function cutOut(
  parts: PagePart[],
  signal: AbortSignal,
): Promise<PagePicture[]> {
  const cut: PagePicture[] = []
  for (let from = 0; from < parts.length; from += PAGES_A_WORKER) {
    const some = parts.slice(from, from + PAGES_A_WORKER)
    await work({ kind: 'cut', parts: some }, signal, (told) => {
      if (told.kind === 'part') cut.push(told.page)
    })
  }
  return cut
}
