// What is set for the tools, kept in this browser. It is apart from the app's
// settings, which every page starts with.

import type { ClickSound } from '@gakufu/playback'
import {
  A_RANGE,
  TEMPO_RANGE,
  TUNINGS,
  type Between,
  type Pace,
} from '@gakufu/tools'
import { useSyncExternalStore } from 'react'
import type { PlayedTo } from './record/metronomeLead.ts'
import type { Played } from './record/takes.ts'

export type ToolSettings = Pace & {
  // The tool that was last used, by its address.
  tool: string
  // Whether a guitar's strings are tuned, or any note is named.
  tunes: 'guitar' | 'any'
  tuning: keyof typeof TUNINGS
  // What A over middle C is, in hertz.
  a: number
  clickSound: ClickSound
  // What is recorded, and to what beat.
  played: Played
  playedTo: PlayedTo
}

export const DEFAULTS: ToolSettings = {
  tool: 'tuner',
  tunes: 'guitar',
  tuning: 'standard',
  a: 440,
  tempo: 100,
  beats: 4,
  between: 1,
  clickSound: 'click',
  played: 'voice',
  playedTo: 'none',
}

export const BEATS_RANGE = { min: 1, max: 12 }

export const CLICK_SOUNDS: Record<ClickSound, string> = {
  click: 'Click',
  wood: 'Wood',
  beep: 'Beep',
}

export const PLAYED: Record<Played, string> = {
  voice: 'Whistle or sing',
  recorder: 'Recorder',
  guitar: 'Guitar',
  piano: 'Piano',
  midi: 'MIDI keyboard',
}

// What a take is played to, each named so that it says so by itself in a menu.
export const PLAYED_TO: Record<PlayedTo, string> = {
  none: 'No beat',
  click: 'To a click',
  light: 'To a silent beat',
}

export const BETWEEN: Record<Between, string> = {
  1: 'Nothing between',
  2: 'Eighths',
  3: 'Triplets',
  4: 'Sixteenths',
}

export function isKeyOf<Table extends object>(
  table: Table,
  value: unknown,
): value is keyof Table {
  return typeof value === 'string' && Object.hasOwn(table, value)
}

export type Range = { min: number; max: number }

export function within({ min, max }: Range, value: number): number {
  return Math.min(max, Math.max(min, value))
}

function numberIn(range: Range, value: unknown, otherwise: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? within(range, value)
    : otherwise
}

// What was kept, with the default in place of whatever is missing or is no
// longer a choice.
function validated(kept: Record<string, unknown>): ToolSettings {
  const { tool, tunes, tuning, a, tempo, beats, between, clickSound } = kept
  const { played, playedTo } = kept
  const known = DEFAULTS
  return {
    tool: typeof tool === 'string' ? tool : known.tool,
    tunes: tunes === 'any' ? 'any' : 'guitar',
    tuning: isKeyOf(TUNINGS, tuning) ? tuning : known.tuning,
    a: numberIn(A_RANGE, a, known.a),
    tempo: Math.round(numberIn(TEMPO_RANGE, tempo, known.tempo)),
    beats: Math.round(numberIn(BEATS_RANGE, beats, known.beats)),
    between: between === 2 || between === 3 || between === 4 ? between : 1,
    clickSound: isKeyOf(CLICK_SOUNDS, clickSound) ? clickSound : 'click',
    played: isKeyOf(PLAYED, played) ? played : known.played,
    playedTo: isKeyOf(PLAYED_TO, playedTo) ? playedTo : known.playedTo,
  }
}

const KEY = 'gakufu.tools'

function load(): ToolSettings {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return validated(typeof kept === 'object' ? { ...kept } : {})
  } catch {
    // A browser that blocks a site's data has the defaults.
    return DEFAULTS
  }
}

let current = load()
const listeners = new Set<() => void>()

export function getToolSettings(): ToolSettings {
  return current
}

export function chooseForTools(chosen: Partial<ToolSettings>): void {
  current = { ...current, ...chosen }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // There the choice lasts until the page is closed.
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useToolSettings(): ToolSettings {
  return useSyncExternalStore(subscribe, getToolSettings)
}
