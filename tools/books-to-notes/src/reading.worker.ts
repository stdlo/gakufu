// Runs off the main thread, so that all a reading held goes with it: reads the
// pieces it is given and says how far it is.

import { parentPort, workerData } from 'node:worker_threads'
import { keptFiles } from '@gakufu/reader/kept'
import {
  readPieces,
  type ReadPages,
  type ReadProgress,
  type ToRead,
} from '@gakufu/reader/page'

export type FromReader =
  | ReadProgress
  // A piece is read, or with nothing read, no music was found in it.
  | { kind: 'read'; piece: number; read: ReadPages | undefined }

function tell(message: FromReader): void {
  parentPort?.postMessage(message)
}

const asked: ToRead = workerData
await readPieces(asked, keptFiles, {
  onProgress: tell,
  onRead: (piece, read) => tell({ kind: 'read', piece, read }),
})
