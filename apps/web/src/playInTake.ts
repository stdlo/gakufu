// The beats a take is played to in a score: the count, the click, where the take
// is in the score, and how late the microphone hears them.

import {
  measureMetaAt,
  takeBars,
  takeClick,
  takePlace,
  ticksPerSecond,
  type Cursor,
} from '@gakufu/core'
import { Click, type Output } from '@gakufu/playback'
import { useSyncExternalStore } from 'react'
import type { Editor } from './editor.ts'
import {
  assumeDelay,
  delayOf,
  keepDelay,
  lastMeasured,
  measureDelay,
  type Microphone,
} from './microphone.ts'
import type { PlayInChoices } from './playIn.ts'
import { NOT_HEARD } from './playInRefusal.ts'
import { setPlayIn } from './playInState.ts'
import { getEditor } from './store.ts'
import { takeStart } from './take.ts'
import { pickupQuarters } from './tools/record/playedIn.ts'
import type { Lead } from './tools/record/recording.ts'
import { quartersInBeat } from './tools/record/writing.ts'

// How often the panel is told how far the count or the take is.
const SHOW_MILLISECONDS = 250

let playhead: (() => Cursor | undefined) | undefined
const followers = new Set<() => void>()

function setPlayhead(next: typeof playhead): void {
  playhead = next
  for (const follower of followers) follower()
}

// Where a take being played is in the score now.
export function takePlayhead(): Cursor | undefined {
  return playhead?.()
}

// Whether a take is being counted in or played, and so has a place in the
// score that moves.
export function useTakeUnderWay(): boolean {
  return useSyncExternalStore(
    (follower) => {
      followers.add(follower)
      return () => followers.delete(follower)
    },
    () => playhead !== undefined,
  )
}

// Settles when the signal is aborted.
export function ended(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) resolve()
    signal.addEventListener('abort', () => resolve(), { once: true })
  })
}

// How late the microphone hears the speakers, in seconds: as it was
// measured for these devices, or measured now with four clicks.
async function delayThrough(
  microphone: Microphone,
  signal: AbortSignal,
): Promise<number> {
  const { devices, output } = microphone
  if (delayOf(devices) === undefined) {
    setPlayIn({ phase: 'measuring' })
    const measured = await measureDelay(microphone, signal)
    if (measured === undefined) {
      // A browser without that figure is taken to be on time.
      assumeDelay(devices, output.context.outputLatency ?? 0)
      setPlayIn({ message: NOT_HEARD })
    } else {
      keepDelay(devices, measured)
      setPlayIn({ delayMeasured: lastMeasured() })
    }
  }
  return delayOf(devices) ?? 0
}

// Counts in to a take that starts in the editor's measure, and clicks on
// through it, until the signal is aborted. The panel is told when the
// count is over, and the page where the take is. Returns the time on the
// audio clock of the take's first downbeat.
function countIn(
  output: Output,
  choices: PlayInChoices,
  base: Editor,
  signal: AbortSignal,
): number {
  const at = takeStart(base)
  const { tempo, beat } = choices
  const { start, between } = takeClick(base.score, at.measure, choices)
  const click = new Click()
  const downbeat = click.start(
    output,
    (from, to) =>
      between(from, to).filter(({ time }) => beat === 'click' || time < 0),
    start,
    signal,
  )
  const timer = setInterval(() => {
    setPlayIn({ phase: (click.time ?? 0) < 0 ? 'counting' : 'playing' })
  }, SHOW_MILLISECONDS)
  setPlayIn({ phase: 'counting' })
  setPlayhead(() => {
    const tick = Math.max(0, click.time ?? 0) * ticksPerSecond(tempo)
    const bars = takeBars(base.score, at.measure, tick + 1)
    const place = takePlace(bars, tick)
    const measure = at.measure + place.measure
    return measure < getEditor().score.measures.length
      ? { ...at, measure, tick: place.tick }
      : undefined
  })
  signal.addEventListener('abort', () => {
    clearInterval(timer)
    setPlayhead(undefined)
  })
  return downbeat
}

// The score's own beats, from where the take starts in the editor.
export function scoreLead(base: Editor, choices: PlayInChoices): Lead {
  const { score } = base
  const { measure } = takeStart(base)
  const { time } = measureMetaAt(score, measure)
  return {
    tempo: choices.tempo / quartersInBeat(time),
    pickup: (pickupQuarters(score, measure) * 60) / choices.tempo,
    start: (output, signal) => countIn(output, choices, base, signal),
    delay: delayThrough,
  }
}
