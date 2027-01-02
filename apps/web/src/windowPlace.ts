// Where each window stands: docked at an edge, or floating where it was put. It
// is kept on this device for an upright screen and a wide one apart. A phone
// has it at the bottom, whatever is kept.

import { useSyncExternalStore } from 'react'
import type { Side } from './desk.ts'
import { isHandheld } from './pointer.ts'
import { isPhoneSized, LEAST_HEIGHT, LEAST_WIDTH } from './screenSizes.ts'
import type { Size } from './windowBox.ts'

export type WindowName = 'fingering' | 'piano' | 'tuner' | 'metronome'

export type Place = {
  at: Side | 'float'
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

type Screen = 'upright' | 'wide'

// Where each window can stand, in the order that its menu has them. The piano is
// as wide as it can be, and at a side it would have an octave. A tool is used for
// a moment, and stands over what is open.
export const PLACES: Record<WindowName, readonly Place['at'][]> = {
  fingering: ['left', 'bottom', 'right', 'float'],
  piano: ['bottom', 'float'],
  tuner: ['float'],
  metronome: ['float'],
}

// Sizes are in pixels where a rem is 14, as it is in a browser whose letters
// nobody has made larger.
export const REM = Number.parseFloat(
  getComputedStyle(document.documentElement).fontSize,
)
// How high the piano is at the bottom of the screen until it is resized: as low
// as keys are that a hand still plays with ease.
export const PIANO_FOOT = (164 / 14) * REM

// The smallest each window is made by hand. The piano's tools take two rows
// where it is narrow.
export const LEAST: Record<WindowName, Size> = {
  fingering: { width: LEAST_WIDTH, height: LEAST_HEIGHT },
  piano: { width: LEAST_WIDTH, height: (170 / 14) * REM },
  tuner: { width: LEAST_WIDTH, height: (340 / 14) * REM },
  metronome: { width: LEAST_WIDTH, height: (340 / 14) * REM },
}

// Nobody has put it anywhere yet. The piano is at the bottom, and so is any
// window on a tablet, whose page is as wide as the screen: there it narrows no
// music.
function unmoved(name: WindowName): Place {
  const isAtFoot = name === 'piano' || isHandheld()
  return {
    at: isAtFoot && PLACES[name].includes('bottom') ? 'bottom' : 'float',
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

function placeFrom(name: WindowName, stored: unknown): Place {
  const usual = unmoved(name)
  const least = LEAST[name]
  const stands = fieldsOf(stored)
  const { left, top } = fieldsOf(stands.spot)
  const size = fieldsOf(stands.size)
  const width = atLeast(least.width, size.width)
  const height = atLeast(least.height, size.height)
  return {
    at: PLACES[name].find((at) => at === stands.at) ?? usual.at,
    spot: isNumber(left) && isNumber(top) ? { left, top } : undefined,
    size: width && height ? { width, height } : undefined,
    sideWidth: atLeast(least.width, stands.sideWidth),
    footHeight: atLeast(least.height, stands.footHeight),
    underHeight: atLeast(least.height, stands.underHeight),
  }
}

function keyOf(name: WindowName): string {
  return `gakufu.${name}`
}

function load(name: WindowName): Record<Screen, Place> {
  let stored: unknown
  try {
    stored = JSON.parse(localStorage.getItem(keyOf(name)) ?? '{}')
  } catch {
    // Storage that is blocked or holds something else has none.
  }
  const { upright, wide } = fieldsOf(stored)
  return { upright: placeFrom(name, upright), wide: placeFrom(name, wide) }
}

let places = {
  fingering: load('fingering'),
  piano: load('piano'),
  tuner: load('tuner'),
  metronome: load('metronome'),
}
const listeners = new Set<() => void>()

function changed(): void {
  for (const listener of listeners) listener()
}

function screenNow(): Screen {
  return window.innerHeight >= window.innerWidth ? 'upright' : 'wide'
}

export function getPlace(name: WindowName): Place {
  return places[name][screenNow()]
}

// Puts a window somewhere, for as long as the page is open.
export function putWindow(name: WindowName, place: Partial<Place>): void {
  const screen = screenNow()
  const now = { ...places[name][screen], ...place }
  places = { ...places, [name]: { ...places[name], [screen]: now } }
  changed()
}

// Docks a window at an edge. The size it was given by hand while it floated
// goes with that.
export function dockWindow(name: WindowName, side: Side): void {
  putWindow(name, { at: side, size: undefined })
}

// Keeps where it was put for the next time.
export function keepWindow(name: WindowName): void {
  try {
    localStorage.setItem(keyOf(name), JSON.stringify(places[name]))
  } catch {
    // A browser that blocks a site's data has it until the page is closed.
  }
}

// Calls back as a window is put anywhere, and as the screen's size changes.
export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('resize', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('resize', listener)
  }
}

export function usePlace(name: WindowName): Place {
  return useSyncExternalStore(subscribe, () => getPlace(name))
}

// Where it stands on this screen, the same while it is dragged about.
export function useStandsAt(name: WindowName): Place['at'] {
  return useSyncExternalStore(subscribe, () =>
    isPhoneSized(window.innerWidth, window.innerHeight)
      ? 'bottom'
      : getPlace(name).at,
  )
}
