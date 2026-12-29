// What every take played to a click shares: the count, where the take is
// in the score, how late the microphone hears, and the take written into
// the score as one change.

import {
  takeBars,
  takeClick,
  takePlace,
  ticksPerSecond,
  type Cursor,
  type Take,
} from '@gakufu/core'
import { Click, whenStill, type Output } from '@gakufu/playback'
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
import { NOT_HEARD, SOUND_STOPPED, TAKING } from './playInRefusal.ts'
import { setPlayIn } from './playInState.ts'
import { getEditor, setEditor } from './store.ts'
import { takeStart, withTake, type TakeOf } from './take.ts'
import { inWords } from './pointer.ts'

// How often the panel is told how far the count or the take is.
export const SHOW_MILLISECONDS = 250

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

// Ends a take whose sound dies under it, and says so.
export function endWhenStill(
  output: Output,
  stop: () => void,
  signal: AbortSignal,
): void {
  whenStill(
    output,
    () => {
      setPlayIn({ message: SOUND_STOPPED })
      stop()
    },
    signal,
  )
}

// How late the microphone hears the speakers, in seconds: as it was
// measured for these devices, or measured now with four clicks.
export async function delayThrough(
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

// Shows the score with a take written from the editor as it was when the
// take started, so that the whole take is one change.
export function showTake(base: Editor, take: Take, takeOf: TakeOf): void {
  const taken = withTake(base, take, takeOf)
  // What a refused edit was told stays for as long as the take.
  const isTold = getEditor().notice === inWords(TAKING)
  setEditor(isTold ? { ...taken, notice: inWords(TAKING) } : taken)
}

// Counts in to a take that starts in the editor's measure, and clicks on
// through it, until the signal is aborted. The panel is told when the
// count is over, and the page where the take is. Returns the time on the
// audio clock of the take's first downbeat.
export function countIn(
  output: Output,
  choices: PlayInChoices,
  base: Editor,
  after: 'playing' | 'recording',
  signal: AbortSignal,
): number {
  const at = takeStart(base)
  const { tempo, clickThrough } = choices
  const { start, between } = takeClick(base.score, at.measure, choices)
  const click = new Click()
  const downbeat = click.start(
    output,
    (from, to) =>
      between(from, to).filter(({ time }) => clickThrough || time < 0),
    start,
    signal,
  )
  const timer = setInterval(() => {
    setPlayIn({ phase: (click.time ?? 0) < 0 ? 'counting' : after })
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
