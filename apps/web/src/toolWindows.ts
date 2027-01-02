// The tools that are open as windows over whatever else is open: the tuner and the
// metronome, on a computer. They stay as the score under them is left for
// another.

import { useSyncExternalStore } from 'react'
import { NOTHING } from './clearOfWork.ts'
import { isHandheld } from './pointer.ts'
import { isPhoneSized } from './screenSizes.ts'
import { bothCovered, type Covered } from './windowBox.ts'
import type { WindowName } from './windowPlace.ts'

export type ToolWindow = Extract<WindowName, 'tuner' | 'metronome'>

type Shown = {
  // In the order they were opened.
  open: ToolWindow[]
  // How much of the page's height they lie over together.
  covers: Covered
}

let shown: Shown = { open: [], covers: NOTHING }
const covers = new Map<ToolWindow, Covered>()
const listeners = new Set<() => void>()

function show(change: Partial<Shown>): void {
  shown = { ...shown, ...change }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Whether the screen has room for a tool beside what is under it. One in a hand
// has it over the whole screen.
export function hasRoomForTools(): boolean {
  return !isHandheld() && !isPhoneSized(window.innerWidth, window.innerHeight)
}

// Opens a tool's window, or closes it.
export function toggleToolWindow(name: ToolWindow): void {
  const { open } = shown
  show({
    open: open.includes(name)
      ? open.filter((one) => one !== name)
      : [...open, name],
  })
}

// Hears how much of the page a tool's window lies over.
export function coverWith(name: ToolWindow, covered: Covered): void {
  covers.set(name, covered)
  const { top, bottom } = [...covers.values()].reduce(bothCovered, NOTHING)
  if (top === shown.covers.top && bottom === shown.covers.bottom) return
  show({ covers: { top, bottom } })
}

export function useToolWindows(): Shown {
  return useSyncExternalStore(subscribe, () => shown)
}
