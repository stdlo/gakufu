// Where the fingering window stands: docked at an edge, or floating where it
// was put. It is kept on this device for an upright screen and a wide one
// apart. A phone has it at the bottom, whatever is kept.

import { useSyncExternalStore } from 'react'
import { isPhoneSized, type Side } from './desk.ts'
import { isHandheld } from './pointer.ts'
import {
  hasDeskFor,
  isOnDesk,
  LEAST_HEIGHT,
  LEAST_WIDTH,
  SHEET,
  usualWidth,
  type Size,
} from './windowBox.ts'

export type Place = {
  at: Side | 'float'
  // The edge that it docks at by its button: the one it was last docked at.
  dock: Side
  // Where it floats, from the corner of the score's room, once it was put
  // somewhere.
  spot: { left: number; top: number } | undefined
  // How large it was made by hand while it floats. With none it fits what is
  // in it.
  size: Size | undefined
  // How wide it was made by hand docked at a side.
  sideWidth: number | undefined
  // How high it was made by hand, docked at the bottom of the screen and under
  // something else at a side.
  footHeight: number | undefined
  underHeight: number | undefined
}

const KEY = 'gakufu.fingering'
type Screen = 'upright' | 'wide'
const SIDES = ['left', 'right', 'bottom'] as const

// How large it is until it is resized, in pixels where a rem is 14, as it is in
// a browser whose letters nobody has made larger: how wide at a side, how wide
// where it floats, and at the bottom of the screen a quarter of the height,
// within these.
const REM = Number.parseFloat(
  getComputedStyle(document.documentElement).fontSize,
)
const SIDE_WIDTH = (360 / 14) * REM
const FLOAT_WIDTH = (520 / 14) * REM
const FOOT = 1 / 4
const LEAST_FOOT = (165 / 14) * REM
const MOST_FOOT = (240 / 14) * REM

// How wide it floats in a room until it is resized.
export function usualFloatWidth(room: Size): number {
  return usualWidth(room, FLOAT_WIDTH, SIDE_WIDTH)
}

export function usualFootHeight(screenHeight: number): number {
  const share = Math.round(screenHeight * FOOT)
  return Math.max(LEAST_FOOT, Math.min(share, MOST_FOOT))
}

// Nobody has put it anywhere yet. On a tablet, whose page is as wide as the
// screen, it is at the bottom, where it narrows no music.
function unmoved(): Place {
  return {
    at: isHandheld() ? 'bottom' : 'float',
    dock: isHandheld() ? 'bottom' : 'right',
    spot: undefined,
    size: undefined,
    sideWidth: undefined,
    footHeight: undefined,
    underHeight: undefined,
  }
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function atLeast(least: number, stored: unknown): number | undefined {
  return isNumber(stored) ? Math.max(least, stored) : undefined
}

function fieldsOf(stored: unknown): Partial<Record<string, unknown>> {
  return stored && typeof stored === 'object' ? { ...stored } : {}
}

function placeFrom(stored: unknown): Place {
  const usual = unmoved()
  const stands = fieldsOf(stored)
  const { left, top } = fieldsOf(stands.spot)
  const size = fieldsOf(stands.size)
  const width = atLeast(LEAST_WIDTH, size.width)
  const height = atLeast(LEAST_HEIGHT, size.height)
  const dock = SIDES.find((side) => side === stands.dock)
  const at = SIDES.find((side) => side === stands.at)
  return {
    at: at ?? (stands.at === 'float' ? 'float' : usual.at),
    dock: dock ?? at ?? usual.dock,
    spot: isNumber(left) && isNumber(top) ? { left, top } : undefined,
    size: width && height ? { width, height } : undefined,
    sideWidth: atLeast(LEAST_WIDTH, stands.sideWidth),
    footHeight: atLeast(LEAST_HEIGHT, stands.footHeight),
    underHeight: atLeast(LEAST_HEIGHT, stands.underHeight),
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

// Docks the window at an edge. The size it was given by hand while it floated
// goes with that.
export function dockWindow(side: Side): void {
  putWindow({ at: side, dock: side, size: undefined })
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
    Math.min(
      getPlace().sideWidth ?? SIDE_WIDTH,
      Math.floor(window.innerWidth / 2),
    ),
  )
  return { at, sideWidth }
}

// Whether the window would open with no music under it and none made narrower,
// with the score's place as wide as the whole window.
export function opensClear(): boolean {
  const { innerWidth: width, innerHeight: height } = window
  if (isHandheld() || isPhoneSized(width, height)) return false
  const { at, spot, size, sideWidth = SIDE_WIDTH } = getPlace()
  if (at === 'bottom') return false
  if (at !== 'float') return width - sideWidth >= SHEET
  const room = { width, height }
  const ownWidth = size?.width ?? usualFloatWidth(room)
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
