// How large a window is until it is resized, and whether the fingering would open
// over the music.

import { useSyncExternalStore } from 'react'
import { isPhoneSized } from './screenSizes.ts'
import { isHandheld } from './pointer.ts'
import {
  hasDeskFor,
  isOnDesk,
  SHEET,
  usualWidth,
  type Size,
} from './windowBox.ts'
import {
  getPlace,
  PIANO_FOOT,
  REM,
  subscribe,
  type WindowName,
} from './windowPlace.ts'

const SIDE_WIDTH = (360 / 14) * REM
const FLOAT_WIDTH = (520 / 14) * REM
// The piano has its tools in one row over its keys at this width.
const PIANO_WIDTH = (640 / 14) * REM
// A tool is as large as it is read at from behind an instrument: all of it is in
// sight, and it leaves the larger part of a line of music beside it.
const TOOL = { width: (330 / 14) * REM, height: (500 / 14) * REM }
// Docked at the bottom of the screen the fingering has a quarter of the height,
// within these.
const FOOT = 1 / 4
const LEAST_FOOT = (165 / 14) * REM
const MOST_FOOT = (240 / 14) * REM

export function usualFloatWidth(name: WindowName, room: Size): number {
  if (name === 'piano') return PIANO_WIDTH
  return name === 'fingering'
    ? usualWidth(room, FLOAT_WIDTH, SIDE_WIDTH)
    : TOOL.width
}

// How high a window is that fills the height it is given. Any other is as high
// as what is in it.
export function usualFloatHeight(name: WindowName): number | undefined {
  return name === 'tuner' || name === 'metronome' ? TOOL.height : undefined
}

export function usualFootHeight(
  name: WindowName,
  screenHeight: number,
): number {
  if (name === 'piano') return PIANO_FOOT
  const share = Math.round(screenHeight * FOOT)
  return Math.max(LEAST_FOOT, Math.min(share, MOST_FOOT))
}

// How wide a window is at a side, the same while it is dragged about.
export function useSideWidth(name: WindowName): number {
  return useSyncExternalStore(subscribe, () =>
    Math.min(
      getPlace(name).sideWidth ?? SIDE_WIDTH,
      Math.floor(window.innerWidth / 2),
    ),
  )
}

// Whether the fingering would open with no music under it and none made narrower,
// with the score's place as wide as the whole window.
export function opensClear(): boolean {
  const { innerWidth: width, innerHeight: height } = window
  if (isHandheld() || isPhoneSized(width, height)) return false
  const { at, spot, size, sideWidth = SIDE_WIDTH } = getPlace('fingering')
  if (at === 'bottom') return false
  if (at !== 'float') return width - sideWidth >= SHEET
  const room = { width, height }
  const ownWidth = size?.width ?? usualFloatWidth('fingering', room)
  return spot
    ? isOnDesk(room, { left: spot.left, width: ownWidth }, false)
    : hasDeskFor(room, ownWidth)
}
