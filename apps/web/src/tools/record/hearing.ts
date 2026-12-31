// The notes in what was recorded, by what it was played on.

import {
  newPartSettings,
  playedNotes,
  type PlayedNote,
  type Range,
} from '@gakufu/core'
import { PlayInRefused } from '../../playInRefusal.ts'
import { openTranscriber } from '../../transcriber.ts'
import type { ToHear } from './hear.worker.ts'
import type { Played } from './takes.ts'

const NOT_HEARD = 'The listener stopped. Open the take to try again.'

// From a low voice to a high whistle.
const VOICE: Range = { lowest: 40, highest: 108 }
// From an alto recorder's lowest note to a soprano's highest.
const RECORDER: Range = { lowest: 65, highest: 98 }

export type Sound = { samples: Float32Array<ArrayBuffer>; rate: number }

function lineIn(
  { samples, rate }: Sound,
  range: Range,
  signal: AbortSignal,
): Promise<PlayedNote[]> {
  const worker = new Worker(new URL('./hear.worker.ts', import.meta.url), {
    type: 'module',
  })
  signal.addEventListener('abort', () => worker.terminate())
  return new Promise((resolve, reject) => {
    worker.addEventListener('message', ({ data }: MessageEvent<PlayedNote[]>) =>
      resolve(data),
    )
    worker.addEventListener('error', () => reject(new PlayInRefused(NOT_HEARD)))
    const recording: ToHear = { samples, rate, range }
    worker.postMessage(recording)
  })
}

async function chordsIn(
  { samples, rate }: Sound,
  instrument: 'guitar' | 'piano',
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<PlayedNote[]> {
  const transcriber = openTranscriber(signal)
  await transcriber.ready
  // The page still draws the recording and plays it.
  transcriber.hear(samples.slice())
  const heard = await transcriber.transcribe(rate, onProgress)
  const settings = newPartSettings(instrument)
  return playedNotes(heard, { instrument, staves: [], ...settings })
}

// Hears a recording, away from the page's thread. `onProgress` is told how far
// it is, from 0 to 1, where that is known.
export async function hearNotes(
  sound: Sound,
  played: Exclude<Played, 'midi'>,
  onProgress: (share: number) => void,
  leaving: AbortSignal,
): Promise<PlayedNote[]> {
  const over = new AbortController()
  const signal = AbortSignal.any([leaving, over.signal])
  try {
    if (played === 'voice') return await lineIn(sound, VOICE, signal)
    if (played === 'recorder') return await lineIn(sound, RECORDER, signal)
    return await chordsIn(sound, played, onProgress, signal)
  } finally {
    over.abort()
  }
}
