// Where the fingering window stands: docked at an edge, or floating where it
// was put. It is kept on this device for an upright screen and a wide one
// apart. A phone has it at the bottom, whatever is kept.

import { useSyncExternalStore } from 'react'
import { isPhoneSized, type Side } from './desk.ts'
import { isHandheld } from './pointer.ts'
import { hasDeskFor, isOnDesk, LEAST_WIDTH, SHEET } from './windowBox.ts'

export type Place = {
  at: Side | 'float'
  // Where it floats, from the corner of the score's room, once it was put
  // somewhere, and how wide it is there.
  spot: { left: number; top: number } | undefined
  width: number
  // How wide it is docked at a side.
  sideWidth: number
}

const KEY = 'gakufu.fingering'
type Screen = 'upright' | 'wide'
const EDGES = ['left', 'right', 'bottom', 'float'] as const

// How wide it is until it is resized: 360 pixels where a rem is 14, as it is in a
// browser whose letters nobody has made larger.
const REM = Number.parseFloat(
  getComputedStyle(document.documentElement).fontSize,
)
const USUAL_WIDTH = (360 / 14) * REM

// Nobody has put it anywhere yet. On a tablet, whose page is as wide as the
// screen, it is at the bottom, where it narrows no music.
function unmoved(): Place {
  return {
    at: isHandheld() ? 'bottom' : 'float',
    spot: undefined,
    width: USUAL_WIDTH,
    sideWidth: USUAL_WIDTH,
  }
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function widthFrom(stored: unknown): number {
  return isNumber(stored) ? Math.max(LEAST_WIDTH, stored) : USUAL_WIDTH
}

function fieldsOf(stored: unknown): Partial<Record<string, unknown>> {
  return stored && typeof stored === 'object' ? { ...stored } : {}
}

function placeFrom(stored: unknown): Place {
  const usual = unmoved()
  const { at, spot, width, sideWidth } = fieldsOf(stored)
  const { left, top } = fieldsOf(spot)
  return {
    at: EDGES.find((edge) => edge === at) ?? usual.at,
    spot: isNumber(left) && isNumber(top) ? { left, top } : undefined,
    width: widthFrom(width),
    sideWidth: widthFrom(sideWidth),
  }
}

function load(): Record<Screen, Place> {
  let stored: unknown
  try {
    stored = JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    // Storage that is blocked or holds something else has none.
  }
  const { upright, wide } = fieldsOf(stored)
  return { upright: placeFrom(upright), wide: placeFrom(wide) }
}

let places = load()
const listeners = new Set<() => void>()

function changed(): void {
  for (const listener of listeners) listener()
}

function screenNow(): Screen {
  return window.innerHeight >= window.innerWidth ? 'upright' : 'wide'
}

export function getPlace(): Place {
  return places[screenNow()]
}

// Puts the window somewhere, for as long as the page is open.
export function putWindow(place: Partial<Place>): void {
  const screen = screenNow()
  places = { ...places, [screen]: { ...places[screen], ...place } }
  changed()
}

// Keeps where it was put for the next time.
export function keepWindow(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(places))
  } catch {
    // A browser that blocks a site's data has it until the page is closed.
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('resize', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('resize', listener)
  }
}

export function usePlace(): Place {
  return useSyncExternalStore(subscribe, getPlace)
}

// Where it stands on this screen, and how wide it is at a side: all the rest
// of the screen has to know, and the same while it is dragged about.
export function useDocked(): { at: Place['at']; sideWidth: number } {
  const at = useSyncExternalStore(subscribe, () =>
    isPhoneSized(window.innerWidth, window.innerHeight)
      ? 'bottom'
      : getPlace().at,
  )
  const sideWidth = useSyncExternalStore(subscribe, () =>
    Math.min(getPlace().sideWidth, Math.floor(window.innerWidth / 2)),
  )
  return { at, sideWidth }
}

// Whether the window would open with no music under it and none made narrower,
// with the score's place as wide as the whole window.
export function opensClear(): boolean {
  const { innerWidth: width, innerHeight: height } = window
  if (isHandheld() || isPhoneSized(width, height)) return false
  const { at, spot, width: ownWidth, sideWidth } = getPlace()
  if (at === 'bottom') return false
  if (at !== 'float') return width - sideWidth >= SHEET
  const room = { width, height }
  return spot
    ? isOnDesk(room, { left: spot.left, width: ownWidth }, false)
    : hasDeskFor(room, ownWidth)
}

export function useWindowSize(): { width: number; height: number } {
  return {
    width: useSyncExternalStore(subscribe, () => window.innerWidth),
    height: useSyncExternalStore(subscribe, () => window.innerHeight),
  }
}
