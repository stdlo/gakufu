// Runs off the page's thread, so the page stays usable: reads the music of
// the pieces it is sent, once, and says how far it is. The page ends it, and
// with it all it holds, by ending the worker.

import {
  NotFetched,
  readPieces,
  type ReadPages,
  type ReadProgress,
  type ToRead,
} from '@gakufu/reader/page'

export type FromReader =
  | ReadProgress
  // A piece is read, or with nothing read, no music was found in it.
  | { kind: 'read'; piece: number; read?: ReadPages }
  | { kind: 'finished' }
  // What reads music could not be fetched, or it broke, as when it runs out
  // of memory.
  | { kind: 'failed'; while: 'fetching' | 'reading' }

function tell(message: FromReader): void {
  postMessage(message)
}

addEventListener('message', ({ data }: MessageEvent<ToRead>) => {
  readPieces(data, {
    onProgress: tell,
    onRead: (piece, read) => tell({ kind: 'read', piece, read }),
  }).then(
    () => tell({ kind: 'finished' }),
    (error: unknown) =>
      tell({
        kind: 'failed',
        while: error instanceof NotFetched ? 'fetching' : 'reading',
      }),
  )
})
