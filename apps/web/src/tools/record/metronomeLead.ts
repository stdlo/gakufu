// The beats of the metronome in Tools, for a take that Record makes.

import { Click, type ClickSound, type Output } from '@gakufu/playback'
import { ticksIn, type Counting } from '@gakufu/tools'
import { delayOf } from '../../microphone.ts'
import type { Lead } from './recording.ts'

// The silent count starts this long after it is asked for, as a click does.
const LIGHT_DELAY = 0.1

// What a take is played to: nothing, a click, or lights that make no sound.
export type PlayedTo = 'none' | 'click' | 'light'

export type Beats = {
  to: PlayedTo
  tempo: number
  // In a measure.
  beats: number
  clickSound: ClickSound
}

// One measure is counted in, and the beats go on from there.
export function countingOf({ tempo, beats }: Beats): Counting {
  return { tempo, beats, between: 1, from: (-beats * 60) / tempo, first: 0 }
}

export function metronomeLead(chosen: Beats): Lead | undefined {
  const { to, tempo, clickSound } = chosen
  if (to === 'none') return undefined
  const counting = countingOf(chosen)
  if (to === 'light') {
    const start = ({ context }: Output) =>
      context.currentTime + LIGHT_DELAY - counting.from
    return { tempo, start }
  }
  return {
    tempo,
    start: (output, signal) =>
      new Click().start(
        output,
        (from, before) => ticksIn(counting, from, before),
        counting.from,
        signal,
        clickSound,
      ),
    // How late the microphone hears what is played to the click, which itself
    // is heard a little after the audio clock has it.
    delay: async ({ devices, output }) =>
      delayOf(devices) ?? output.context.outputLatency,
  }
}
