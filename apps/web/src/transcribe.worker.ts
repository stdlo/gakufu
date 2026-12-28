// Runs off the page's thread, so the page stays usable: keeps the sound
// of a take as it is recorded, then hears its notes with the model. The
// page ends it, and with it all it holds, by ending the worker.

import {
  likelihoodsOf,
  loadModel,
  notesOf,
  resampled,
  type TranscribedNote,
} from '@gakufu/transcribe'
import { MODEL_ADDRESSES } from '@gakufu/transcribe/files'

export type ToTranscriber =
  // Sound of the take, in the order it was recorded,
  | { kind: 'sound'; samples: Float32Array }
  // and, once it is all there, how many samples a second it has.
  | { kind: 'transcribe'; sampleRate: number }

export type FromTranscriber =
  | { kind: 'ready' }
  // The model, or the runtime it needs, could not be fetched or started,
  // or failed while it was hearing.
  | { kind: 'failed' }
  // How much of the recording has been heard, from 0 to 1.
  | { kind: 'progress'; share: number }
  | { kind: 'notes'; notes: TranscribedNote[] }

function tell(message: FromTranscriber): void {
  postMessage(message)
}

async function fetched(address: string): Promise<Response> {
  const response = await fetch(address)
  if (!response.ok) throw new Error(`${address}: ${response.status}`)
  return response
}

async function model() {
  const [description, weights] = await Promise.all([
    fetched(MODEL_ADDRESSES.description).then((response) => response.json()),
    fetched(MODEL_ADDRESSES.weights).then((response) => response.arrayBuffer()),
  ])
  return loadModel({ description, weights, runtime: MODEL_ADDRESSES.runtime })
}

const hearing = model()
hearing.then(
  () => tell({ kind: 'ready' }),
  () => tell({ kind: 'failed' }),
)

const pieces: Float32Array[] = []

async function transcribe(sampleRate: number): Promise<void> {
  const length = pieces.reduce((sum, piece) => sum + piece.length, 0)
  const recorded = new Float32Array(length)
  let filled = 0
  for (const piece of pieces) {
    recorded.set(piece, filled)
    filled += piece.length
  }
  pieces.length = 0
  const likelihoods = await likelihoodsOf(
    resampled(recorded, sampleRate),
    await hearing,
    (share) => tell({ kind: 'progress', share }),
  )
  tell({ kind: 'notes', notes: notesOf(likelihoods) })
}

addEventListener('message', ({ data }: MessageEvent<ToTranscriber>) => {
  if (data.kind === 'sound') pieces.push(data.samples)
  else transcribe(data.sampleRate).catch(() => tell({ kind: 'failed' }))
})
