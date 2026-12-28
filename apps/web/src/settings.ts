// How the app looks and works, as the owner has set it on this device. Each setting
// is one choice from a short list, kept in the browser.

import { useSyncExternalStore } from 'react'

export const CHOICES = {
  // The whole look: a printed label's, or the plain one.
  look: ['label', 'plain'],
  theme: ['system', 'light', 'dark'],
  accent: ['vermilion', 'blue', 'teal', 'violet', 'rose', 'amber'],
  paper: ['white', 'cream'],
  scoreSize: ['small', 'medium', 'large'],
  density: ['comfortable', 'compact'],
  measureNumbers: ['shown', 'hidden'],
  octaveMarks: ['shown', 'hidden'],
  hints: ['shown', 'hidden'],
  // The app's name over the library, in Latin letters or in kanji.
  wordmark: ['Gakufu', '楽譜'],
  // Where the notes of a MIDI take go on a piano part: one staff, or both.
  hands: ['staff', 'hands'],
  // Whether the library has been given its two sample scores, which it is
  // once, so that a library emptied later stays empty.
  samples: ['wanted', 'given'],
} as const

export type Settings = {
  [Key in keyof typeof CHOICES]: (typeof CHOICES)[Key][number]
}

const DEFAULTS: Settings = {
  look: 'label',
  theme: 'system',
  accent: 'vermilion',
  paper: 'white',
  scoreSize: 'medium',
  density: 'comfortable',
  measureNumbers: 'shown',
  octaveMarks: 'shown',
  hints: 'shown',
  wordmark: 'Gakufu',
  hands: 'staff',
  samples: 'wanted',
}

// How much larger or smaller each score size draws the music.
export const SCORE_SCALE: Record<Settings['scoreSize'], number> = {
  small: 0.85,
  medium: 1,
  large: 1.2,
}

const KEY = 'gakufu.settings'
const listeners = new Set<() => void>()
const prefersDark = window.matchMedia('(prefers-color-scheme: dark)')

// The stored value when it is one of the choices, or else the default.
function pick<Choice extends string>(
  choices: readonly Choice[],
  stored: unknown,
  fallback: Choice,
): Choice {
  return choices.find((choice) => choice === stored) ?? fallback
}

// Settings from stored values, with anything missing or no longer
// offered replaced by its default.
function validated(stored: Record<string, unknown>): Settings {
  return {
    look: pick(CHOICES.look, stored.look, DEFAULTS.look),
    theme: pick(CHOICES.theme, stored.theme, DEFAULTS.theme),
    accent: pick(CHOICES.accent, stored.accent, DEFAULTS.accent),
    paper: pick(CHOICES.paper, stored.paper, DEFAULTS.paper),
    scoreSize: pick(CHOICES.scoreSize, stored.scoreSize, DEFAULTS.scoreSize),
    density: pick(CHOICES.density, stored.density, DEFAULTS.density),
    measureNumbers: pick(
      CHOICES.measureNumbers,
      stored.measureNumbers,
      DEFAULTS.measureNumbers,
    ),
    octaveMarks: pick(
      CHOICES.octaveMarks,
      stored.octaveMarks,
      DEFAULTS.octaveMarks,
    ),
    hints: pick(CHOICES.hints, stored.hints, DEFAULTS.hints),
    wordmark: pick(CHOICES.wordmark, stored.wordmark, DEFAULTS.wordmark),
    hands: pick(CHOICES.hands, stored.hands, DEFAULTS.hands),
    samples: pick(CHOICES.samples, stored.samples, DEFAULTS.samples),
  }
}

function load(): Settings {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return validated(parsed && typeof parsed === 'object' ? { ...parsed } : {})
  } catch {
    // Stored text that isn't JSON is as good as nothing stored.
    return DEFAULTS
  }
}

let current = load()
// Whether the browser keeps what is chosen. One that blocks a site's data
// refuses, and a choice then lasts until the page is closed.
let isKept = true

// Puts the settings on the page, where the stylesheet reads them. A dark
// page is marked as such, whether chosen or taken from the system, so
// the drawn music can be turned over to match.
function apply(): void {
  const root = document.documentElement
  const dark =
    current.theme === 'dark' ||
    (current.theme === 'system' && prefersDark.matches)
  root.style.colorScheme = dark ? 'dark' : 'light'
  root.toggleAttribute('data-dark', dark)
  root.dataset.look = current.look
  root.dataset.accent = current.accent
  root.dataset.paper = current.paper
  root.dataset.density = current.density
}

prefersDark.addEventListener('change', apply)
apply()

// Sets one setting to one of its choices; anything else leaves it be.
export function chooseSetting(key: keyof Settings, choice: string): void {
  // Read again first, so a choice made in another tab is kept.
  current = validated({ ...(isKept ? load() : current), [key]: choice })
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    isKept = false
  }
  changed()
}

function changed(): void {
  apply()
  for (const listener of listeners) listener()
}

// A choice made in another tab shows in this one too.
window.addEventListener('storage', (event) => {
  if (event.key !== KEY) return
  current = load()
  changed()
})

export function getSettings(): Settings {
  return current
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )
}
