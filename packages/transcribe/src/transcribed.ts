// A whole recording, from its samples to its notes.

import { notesOf, type TranscribedNote } from './notes.ts'
import { resampled } from './resample.ts'
import { likelihoodsOf, type Hear } from './windows.ts'

// How much of the time goes to bringing a recording at a browser's rate to
// the model's. The model takes the rest, and making notes next to none.
const RESAMPLING_SHARE = 0.075

// The notes of a recording at `rate` samples a second. `onProgress` is told
// how much of the time it takes has gone, from 0 to 1.
export async function transcribed(
  recording: Float32Array,
  rate: number,
  hear: Hear,
  onProgress: (share: number) => void,
): Promise<TranscribedNote[]> {
  const audio = resampled(recording, rate, (share) =>
    onProgress(share * RESAMPLING_SHARE),
  )
  const likelihoods = await likelihoodsOf(audio, hear, (share) =>
    onProgress(RESAMPLING_SHARE + share * (1 - RESAMPLING_SHARE)),
  )
  return notesOf(likelihoods)
}
