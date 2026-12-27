// Playing the open score.

import {
  measureTicks,
  performScore,
  timeOfEvent,
  type Cursor,
  type Performance,
} from '@gakufu/core'
import { Player } from '@gakufu/playback'
import { getEditor } from './store.ts'

const player = new Player()
let performance: Performance | undefined

export function isPlaying(): boolean {
  return player.isPlaying
}

// Plays from the selected note, or pauses.
export function togglePlayback(): void {
  if (player.isPlaying) {
    player.pause()
    return
  }
  const { score, selection } = getEditor()
  performance = performScore(score)
  player.load(performance)
  const from = selection && timeOfEvent(score, performance, selection.head)
  void player.play(from ?? 0)
}

export function stopPlayback(): void {
  player.stop()
}

export function setSpeed(scale: number): void {
  player.setTempoScale(scale)
}

// Where the sound is now, as a place in the score's top staff.
export function playhead(): Cursor | undefined {
  if (!performance || !player.isPlaying) return undefined
  const position = player.position
  const measure = performance.measures.findLast((m) => m.start <= position)
  const meta = measure && getEditor().score.measures[measure.measure]
  if (!measure || !meta) return undefined
  const through = Math.min(1, (position - measure.start) / measure.length)
  return {
    part: 0,
    staff: 0,
    measure: measure.measure,
    voice: 0,
    tick: through * measureTicks(meta.time),
  }
}
