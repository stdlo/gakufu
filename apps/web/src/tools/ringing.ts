// The note a string is tuned to, sounded to tune by.

import type { Output } from '@gakufu/playback'

// How strong each overtone is, from the fundamental on. A phone's speaker gives
// nothing of a low string's fundamental, which is then heard by the rest.
const STRENGTHS = [0, 1, 0.8, 0.7, 0.5, 0.4, 0.3, 0.2, 0.15, 0.1]

export const RINGS_SECONDS = 2.5
const LOUDNESS = 0.35
const SWELL_SECONDS = 0.01
// By when it has died away to about a third.
const DECAY_SECONDS = 1
const FADE_SECONDS = 0.05

// Rings a note once, until the signal is aborted.
export function ring(
  { context, master }: Output,
  hertz: number,
  signal: AbortSignal,
): void {
  const now = context.currentTime
  const gain = new GainNode(context, { gain: 0 })
  gain.gain.setValueAtTime(0, now)
  gain.gain.linearRampToValueAtTime(LOUDNESS, now + SWELL_SECONDS)
  gain.gain.setTargetAtTime(0, now + SWELL_SECONDS, DECAY_SECONDS)
  const string = new OscillatorNode(context, {
    type: 'custom',
    frequency: hertz,
    periodicWave: new PeriodicWave(context, { imag: STRENGTHS }),
  })
  string.connect(gain).connect(master)
  string.start(now)
  string.stop(now + RINGS_SECONDS)
  signal.addEventListener('abort', () => {
    const { currentTime } = context
    gain.gain.cancelScheduledValues(currentTime)
    gain.gain.setTargetAtTime(0, currentTime, FADE_SECONDS / 3)
    string.stop(currentTime + FADE_SECONDS)
  })
}
