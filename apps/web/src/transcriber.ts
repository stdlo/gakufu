// The transcriber, which hears the chords of a recorded take: a worker
// that is started, and whose model is fetched, only when a take asks for
// it. Ending the take ends the worker, and the recording goes with it.

import type { TranscribedNote } from '@gakufu/core'
import { PlayInRefused } from './playInRefusal.ts'
import type { FromTranscriber, ToTranscriber } from './transcribe.worker.ts'

const NOT_STARTED =
  'The part of the app that hears chords couldn’t be started. The first ' +
  'time it is used it is fetched, which needs the network; after that it ' +
  'is kept. Press Start again once you are online.'

const NOT_WRITTEN =
  'What was recorded couldn’t be written down: the part of the app that ' +
  'hears chords stopped. Press Start to record it again.'

export type Transcriber = {
  // Settles once the model can hear, and rejects when it can't be
  // fetched or started.
  ready: Promise<void>
  // Takes the next samples of the recording, which the page gives away.
  hear: (samples: Float32Array) => void
  // The notes of all it was given, with their times in seconds from the
  // first sample. `onProgress` is told how far it is, from 0 to 1.
  transcribe: (
    sampleRate: number,
    onProgress: (share: number) => void,
  ) => Promise<TranscribedNote[]>
}

// Starts the transcriber, which runs until the signal is aborted.
export function openTranscriber(signal: AbortSignal): Transcriber {
  const worker = new Worker(
    new URL('./transcribe.worker.ts', import.meta.url),
    { type: 'module' },
  )
  const send = (message: ToTranscriber, transfer: Transferable[] = []) =>
    worker.postMessage(message, transfer)
  signal.addEventListener('abort', () => worker.terminate())

  // The worker's next message that `read` makes something of. It never
  // comes once the take has ended, and fails with `refusal` when the
  // worker does.
  const answer = <Answer>(
    read: (message: FromTranscriber) => Answer | undefined,
    refusal: string,
  ): Promise<Answer> =>
    new Promise((resolve, reject) => {
      const stopped = new AbortController()
      const settle = (act: () => void) => {
        stopped.abort()
        act()
      }
      const listening = { signal: AbortSignal.any([signal, stopped.signal]) }
      worker.addEventListener(
        'message',
        ({ data }: MessageEvent<FromTranscriber>) => {
          const found = read(data)
          if (found !== undefined) settle(() => resolve(found))
          if (data.kind === 'failed') {
            settle(() => reject(new PlayInRefused(refusal)))
          }
        },
        listening,
      )
      // The worker's own script could not be fetched, or it broke.
      worker.addEventListener(
        'error',
        () => settle(() => reject(new PlayInRefused(refusal))),
        listening,
      )
    })

  return {
    ready: answer(
      (message) => (message.kind === 'ready' ? true : undefined),
      NOT_STARTED,
    )
      // Only that it is ready matters.
      .then(() => undefined),
    hear: (samples) => send({ kind: 'sound', samples }, [samples.buffer]),
    transcribe: (sampleRate, onProgress) => {
      send({ kind: 'transcribe', sampleRate })
      return answer((message) => {
        if (message.kind === 'progress') onProgress(message.share)
        return message.kind === 'notes' ? message.notes : undefined
      }, NOT_WRITTEN)
    },
  }
}
