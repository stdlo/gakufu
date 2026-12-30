// A take that is recorded and written afterwards, for what one line can't
// hold: chords, and two hands.

import { playedNotes } from '@gakufu/core'
import { turnOn } from '@gakufu/playback'
import { openMicrophone } from './microphone.ts'
import type { PlayInChoices } from './playIn.ts'
import {
  MICROPHONE_GONE,
  NOTHING_HEARD,
  RECORDED_LONG_ENOUGH,
  WRITING_DOWN,
} from './playInRefusal.ts'
import { sayRefusal, setPlayIn } from './playInState.ts'
import {
  countIn,
  delayThrough,
  ended,
  endWhenStill,
  showTake,
} from './playInTake.ts'
import { getEditor, holdEditor } from './store.ts'
import { takeStart } from './take.ts'
import { openTranscriber } from './transcriber.ts'

// A recording starts this long before the first beat, for a note struck
// a moment early,
const LEAD_SECONDS = 0.5
// and ends by itself after this long.
const LONGEST_RECORDING_MILLISECONDS = 5 * 60 * 1000

// Records a take to the click and, once the recording ends, has its notes
// heard by the transcriber and writes them as one change; it settles when
// they are written. The transcriber's model is fetched here, the first
// time this is started. Aborting `recording` ends the recording. `stop` is
// what the Stop button calls, and is called here when the microphone is
// unplugged and after five minutes. Aborting the signal, at any moment,
// drops the take and writes nothing.
export async function takeFromRecording(
  choices: PlayInChoices,
  signal: AbortSignal,
  recording: AbortSignal,
  stop: () => void,
): Promise<void> {
  const base = getEditor()
  const part = base.score.parts[takeStart(base).part]
  if (!part) throw new Error('The take starts in no part of the score')
  await turnOn()
  setPlayIn({ phase: 'fetching' })
  const transcriber = openTranscriber(signal)
  await transcriber.ready

  // The microphone and the click are let go when the recording ends,
  // while the transcriber goes on.
  const recorded = AbortSignal.any([signal, recording])
  const gone = () => {
    setPlayIn({ message: MICROPHONE_GONE })
    stop()
  }
  const microphone = await openMicrophone(gone, recorded)
  const { output } = microphone
  endWhenStill(output, stop, recorded)
  const late = await delayThrough(microphone, recorded)
  const downbeat = countIn(output, choices, base, 'recording', recorded)
  // A sample's time is that of the sound the player made to the click,
  // which the microphone heard a little later.
  let from: number | undefined
  microphone.hearWith((samples, time) => {
    if (time - late < downbeat - LEAD_SECONDS) return
    from ??= time - late
    transcriber.hear(samples)
  })
  const tooLong = setTimeout(() => {
    setPlayIn({ message: RECORDED_LONG_ENOUGH })
    stop()
  }, LONGEST_RECORDING_MILLISECONDS)
  await ended(recorded)
  clearTimeout(tooLong)
  signal.throwIfAborted()

  setPlayIn({ phase: 'transcribing', progress: 0 })
  holdEditor(WRITING_DOWN)
  const heard = await transcriber.transcribe(
    output.context.sampleRate,
    (share) => setPlayIn({ progress: share }),
  )
  const first = (from ?? downbeat) - downbeat
  const notes = playedNotes(heard, part).map((note) => ({
    ...note,
    start: first + note.start,
    end: first + note.end,
  }))
  if (notes.length === 0) {
    sayRefusal(NOTHING_HEARD)
    return
  }
  const takeOf = part.instrument === 'recorder' ? 'line' : choices.hands
  showTake(base, { notes, tempo: choices.tempo, grid: choices.grid }, takeOf)
}
