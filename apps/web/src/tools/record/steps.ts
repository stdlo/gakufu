// What every step after the first works with.

import type { Sound } from './hearing.ts'
import type { Take } from './takes.ts'
import type { TakePlayer } from './useTakePlayer.ts'
import type { Work } from './useWork.ts'
import type { Viewport } from './viewport.ts'

export type OpenTake = {
  take: Take
  // Nothing for one that was played on a MIDI keyboard.
  sound: Sound | undefined
  peaks: Float32Array
}

export type StepProps = {
  opened: OpenTake
  work: Work
  player: TakePlayer
  view: Viewport
}
