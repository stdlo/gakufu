// Runs off the page's thread, so the page stays usable: reads the music
// of the files it is sent, once, and says how far it is. The page ends it,
// and with it all it holds, by ending the worker.

import {
  readFiles,
  ReadRefused,
  type ReadPages,
  type ReadProgress,
  type Refusal,
} from '@gakufu/reader/page'

export type ToReader = {
  // One PDF, or photos of the pages in their order.
  files: File[]
  // Which pages, as typed.
  pages: string
  // The address of the app's `reader/`, which a worker can't tell.
  base: string
}

export type FromReader =
  | ReadProgress
  | { kind: 'read'; read: ReadPages }
  | { kind: 'refused'; refusal: Refusal }
  // What reads music could not be fetched or started, or it broke while
  // it read.
  | { kind: 'failed'; while: 'fetching' | 'reading' }

function tell(message: FromReader): void {
  postMessage(message)
}

addEventListener('message', ({ data }: MessageEvent<ToReader>) => {
  let doing: 'fetching' | 'reading' = 'fetching'
  readFiles(data.files, data.pages, data.base, (progress) => {
    doing = progress.kind === 'fetching' ? 'fetching' : 'reading'
    tell(progress)
  }).then(
    (read) => tell({ kind: 'read', read }),
    (error: unknown) =>
      tell(
        error instanceof ReadRefused
          ? { kind: 'refused', refusal: error.refusal }
          : { kind: 'failed', while: doing },
      ),
  )
})
