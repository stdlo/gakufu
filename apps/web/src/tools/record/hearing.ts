// The notes in what was recorded, by what it was played on.

import {
  instrumentRange,
  newPartSettings,
  playedNotes,
  type Part,
  type PlayedNote,
  type Range,
} from '@gakufu/core'
import type { Likeness } from '@gakufu/tools'
import { PlayInRefused } from '../../playInRefusal.ts'
import { openTranscriber } from '../../transcriber.ts'
import type { ToHear } from './hear.worker.ts'
import type { Recorded } from './takes.ts'

const NOT_HEARD = 'The listener stopped. Try again.'

// From a low voice to a high whistle.
const VOICE: Range = { lowest: 40, highest: 108 }
// From an alto recorder's lowest note to a soprano's highest.
const RECORDER: Range = { lowest: 65, highest: 98 }

export type Sound = { samples: Float32Array<ArrayBuffer>; rate: number }

// The one answer of a worker that runs until then, or until the signal is
// aborted.
function answerOf<Answer>(
  worker: Worker,
  question: ToHear | Sound,
  signal: AbortSignal,
): Promise<Answer> {
  signal.addEventListener('abort', () => worker.terminate())
  return new Promise((resolve, reject) => {
    worker.addEventListener('message', ({ data }: MessageEvent<Answer>) => {
      worker.terminate()
      resolve(data)
    })
    worker.addEventListener('error', () => reject(new PlayInRefused(NOT_HEARD)))
    worker.postMessage(question)
  })
}

function lineIn(
  { samples, rate }: Sound,
  range: Range,
  signal: AbortSignal,
): Promise<PlayedNote[]> {
  const worker = new Worker(new URL('./hear.worker.ts', import.meta.url), {
    type: 'module',
  })
  return answerOf(worker, { samples, rate, range }, signal)
}

// Whether a recording sounds like strings or like breath, away from the page's
// thread.
export function likenessOf(
  sound: Sound,
  signal: AbortSignal,
): Promise<Likeness> {
  const worker = new Worker(
    new URL('./soundsLike.worker.ts', import.meta.url),
    { type: 'module' },
  )
  return answerOf(worker, sound, signal)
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

// Hears a recording, away from the page's thread. What is played on the
// instrument of a score's part is heard by that part's strings or size.
// `onProgress` is told how far it is, from 0 to 1, where that is known.
export async function hearNotes(
  sound: Sound,
  played: Recorded,
  part: Part | undefined,
  onProgress: (share: number) => void,
  leaving: AbortSignal,
): Promise<PlayedNote[]> {
  const its = part?.instrument === played ? part : undefined
  const over = new AbortController()
  const signal = AbortSignal.any([leaving, over.signal])
  try {
    if (played === 'voice') return await lineIn(sound, VOICE, signal)
    if (played === 'recorder') {
      const range = its ? instrumentRange(its) : RECORDER
      return await lineIn(sound, range, signal)
    }
    const own = { instrument: played, staves: [], ...newPartSettings(played) }
    return await chordsIn(sound, its ?? own, onProgress, signal)
  } finally {
    over.abort()
  }
}
