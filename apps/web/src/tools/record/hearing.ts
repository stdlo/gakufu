// The notes in what was recorded, by what it was played on.

import {
  instrumentRange,
  newPartSettings,
  playedNotes,
  type Part,
  type PlayedNote,
  type Range,
} from '@gakufu/core'
import { PlayInRefused } from '../../playInRefusal.ts'
import { openTranscriber } from '../../transcriber.ts'
import type { ToHear } from './hear.worker.ts'
import type { Played } from './takes.ts'

const NOT_HEARD = 'The listener stopped. Try again.'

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
  part: Part,
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<PlayedNote[]> {
  const transcriber = openTranscriber(signal)
  await transcriber.ready
  // The page still draws the recording and plays it.
  transcriber.hear(samples.slice())
  return playedNotes(await transcriber.transcribe(rate, onProgress), part)
}

// Hears a recording, away from the page's thread. What is played for a part of a
// score is heard by that part's strings or size. `onProgress` is told how far
// it is, from 0 to 1, where that is known.
export async function hearNotes(
  sound: Sound,
  played: Exclude<Played, 'midi'>,
  part: Part | undefined,
  onProgress: (share: number) => void,
  leaving: AbortSignal,
): Promise<PlayedNote[]> {
  const over = new AbortController()
  const signal = AbortSignal.any([leaving, over.signal])
  try {
    if (played === 'voice') return await lineIn(sound, VOICE, signal)
    if (played === 'recorder') {
      const range = part ? instrumentRange(part) : RECORDER
      return await lineIn(sound, range, signal)
    }
    const own = { instrument: played, staves: [], ...newPartSettings(played) }
    return await chordsIn(sound, part ?? own, onProgress, signal)
  } finally {
    over.abort()
  }
}
