// What every step after the first works with.

import type { Part } from '@gakufu/core'
import type { History } from '@gakufu/tools'
import type { Sound } from './hearing.ts'
import type { Take, Worked } from './takes.ts'
import type { TakePlayer } from './useTakePlayer.ts'
import type { Work } from './useWork.ts'
import type { Viewport } from './viewport.ts'

export type OpenTake = {
  // As it was opened.
  take: Take
  // What was done to it since.
  history: History<Worked>
  // Aborted once another tab has it.
  lost: AbortSignal
  // Nothing for one that was played on a MIDI keyboard.
  sound: Sound | undefined
  peaks: Float32Array
  // The part of a score that it was played for, if it was.
  part: Part | undefined
}

export type Step = 'take' | 'notes' | 'beat' | 'score'

// The steps that can be gone to. A take with no notes has no beat, and is no
// music yet.
export function stepsReady(opened: OpenTake | undefined): Step[] {
  if (!opened) return ['take']
  const isEmpty = opened.history.now.notes.length === 0
  return isEmpty ? ['take', 'notes'] : ['take', 'notes', 'beat', 'score']
}

// The step that is shown for the one that was gone to: a take's last note may be
// undone at a later step than its notes.
export function stepShown(step: Step, opened: OpenTake | undefined): Step {
  return opened && !stepsReady(opened).includes(step) ? 'notes' : step
}

export type StepProps = {
  opened: OpenTake
  work: Work
  player: TakePlayer
  view: Viewport
}
