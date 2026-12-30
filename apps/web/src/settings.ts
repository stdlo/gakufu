// How the app looks and works, as the user has set it on this device. Each
// setting is one choice from a short list, kept in the browser.

import { useSyncExternalStore } from 'react'
import {
  FALLBACK,
  LOOK_NAMES,
  LOOKS,
  wearLook,
  type LookName,
} from './looks.ts'

export const CHOICES = {
  look: LOOK_NAMES,
  // How Riso is printed: with all of a press's slips and screens, or in
  // register, with less on the page.
  riso: ['full', 'simple'],
  theme: ['system', 'light', 'dark'],
  // What a dark theme does with the score: turns it dark too, or leaves it
  // on its light paper, with the app dark around it.
  darkScore: ['dark', 'light'],
  // In the order of the colour wheel.
  accent: ['vermilion', 'amber', 'teal', 'blue', 'violet', 'rose'],
  paper: ['white', 'cream', 'grey'],
  scoreSize: ['small', 'medium', 'large'],
  measureNumbers: ['shown', 'hidden'],
  octaveMarks: ['shown', 'hidden'],
  hints: ['shown', 'hidden'],
  // The app's name over the library, in Latin letters or in kanji.
  wordmark: ['Gakufu', '楽譜'],
  // How the keys reach one note of a chord: by keys of their own, or by
  // the keys that go from staff to staff as well. Both are there to be
  // tried, until one is kept.
  chordKeys: ['own', 'staff'],
  // What the arrow keys do: what they do in other notation programs, or
  // what H, J, K, and L do. This too is there to be tried.
  arrows: ['notation', 'letters'],
  // Where the notes of a MIDI take go on a piano part: one staff, or both.
  hands: ['staff', 'hands'],
  // Where the fingering panel stands on a screen that is wider than high, and
  // on one that is not. `free` is what nobody has chosen: beside the page
  // where the desk has room for it there, or else at the bottom. A phone has it
  // at the bottom alone.
  widePanel: ['free', 'left', 'bottom', 'right'],
  uprightPanel: ['bottom', 'left', 'right'],
  // Whether it lies over the music there, or beside it, where it takes room
  // from it.
  widePanelLies: ['over', 'beside'],
  uprightPanelLies: ['over', 'beside'],
  phonePanelLies: ['over', 'beside'],
  // Whether the panel says the names of the notes on the neck and the keys.
  panelNames: ['hidden', 'shown'],
  // What the library goes by: when each score was last opened, when it was
  // added, or its name.
  libraryOrder: ['opened', 'added', 'name'],
  // Whether the library has been given its sample scores, which it is
  // once, so that a library emptied later stays empty.
  samples: ['wanted', 'given'],
  // Whether the books from before the library showed each as one row were made
  // so.
  books: ['apart', 'gathered'],
  // Whether a pencil was ever used on this device to write on a page.
  pencil: ['none', 'used'],
  // How large the words of a song are, as a part of their usual size.
  songSize: ['0.7', '0.8', '0.9', '1', '1.15', '1.3', '1.5', '1.75', '2'],
  // Whose shapes of its chords stand over a song.
  songShapes: ['guitar', 'piano', 'none'],
  // How many columns a song has on paper.
  songColumns: ['1', '2'],
  // What the chords of a song sound in, as a guitar's and as a piano's.
  songGuitar: ['guitar', 'nylon-guitar', 'steel-guitar'],
  songPiano: ['piano', 'grand-piano'],
} as const

export type Settings = {
  [Key in keyof typeof CHOICES]: (typeof CHOICES)[Key][number]
}

const DEFAULTS: Settings = {
  look: FALLBACK,
  riso: 'full',
  theme: 'system',
  darkScore: 'dark',
  accent: 'vermilion',
  paper: 'white',
  scoreSize: 'medium',
  measureNumbers: 'shown',
  octaveMarks: 'shown',
  hints: 'shown',
  chordKeys: 'own',
  arrows: 'notation',
  wordmark: 'Gakufu',
  hands: 'staff',
  widePanel: 'free',
  uprightPanel: 'bottom',
  widePanelLies: 'over',
  uprightPanelLies: 'over',
  phonePanelLies: 'over',
  panelNames: 'hidden',
  libraryOrder: 'opened',
  samples: 'wanted',
  books: 'apart',
  pencil: 'none',
  songSize: '1',
  songShapes: 'guitar',
  songColumns: '1',
  songGuitar: 'guitar',
  songPiano: 'piano',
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
    riso: pick(CHOICES.riso, stored.riso, DEFAULTS.riso),
    theme: pick(CHOICES.theme, stored.theme, DEFAULTS.theme),
    darkScore: pick(CHOICES.darkScore, stored.darkScore, DEFAULTS.darkScore),
    accent: pick(CHOICES.accent, stored.accent, DEFAULTS.accent),
    paper: pick(CHOICES.paper, stored.paper, DEFAULTS.paper),
    scoreSize: pick(CHOICES.scoreSize, stored.scoreSize, DEFAULTS.scoreSize),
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
    chordKeys: pick(CHOICES.chordKeys, stored.chordKeys, DEFAULTS.chordKeys),
    arrows: pick(CHOICES.arrows, stored.arrows, DEFAULTS.arrows),
    wordmark: pick(CHOICES.wordmark, stored.wordmark, DEFAULTS.wordmark),
    hands: pick(CHOICES.hands, stored.hands, DEFAULTS.hands),
    widePanel: pick(CHOICES.widePanel, stored.widePanel, DEFAULTS.widePanel),
    uprightPanel: pick(
      CHOICES.uprightPanel,
      stored.uprightPanel,
      DEFAULTS.uprightPanel,
    ),
    widePanelLies: pick(
      CHOICES.widePanelLies,
      stored.widePanelLies,
      DEFAULTS.widePanelLies,
    ),
    uprightPanelLies: pick(
      CHOICES.uprightPanelLies,
      stored.uprightPanelLies,
      DEFAULTS.uprightPanelLies,
    ),
    phonePanelLies: pick(
      CHOICES.phonePanelLies,
      stored.phonePanelLies,
      DEFAULTS.phonePanelLies,
    ),
    panelNames: pick(
      CHOICES.panelNames,
      stored.panelNames,
      DEFAULTS.panelNames,
    ),
    libraryOrder: pick(
      CHOICES.libraryOrder,
      stored.libraryOrder,
      DEFAULTS.libraryOrder,
    ),
    samples: pick(CHOICES.samples, stored.samples, DEFAULTS.samples),
    books: pick(CHOICES.books, stored.books, DEFAULTS.books),
    pencil: pick(CHOICES.pencil, stored.pencil, DEFAULTS.pencil),
    songSize: pick(CHOICES.songSize, stored.songSize, DEFAULTS.songSize),
    songShapes: pick(
      CHOICES.songShapes,
      stored.songShapes,
      DEFAULTS.songShapes,
    ),
    songColumns: pick(
      CHOICES.songColumns,
      stored.songColumns,
      DEFAULTS.songColumns,
    ),
    songGuitar: pick(
      CHOICES.songGuitar,
      stored.songGuitar,
      DEFAULTS.songGuitar,
    ),
    songPiano: pick(CHOICES.songPiano, stored.songPiano, DEFAULTS.songPiano),
  }
}

// What was chosen, as it is stored: only that, so that what was never
// chosen follows the default of the device.
function load(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? { ...parsed } : {}
  } catch {
    // Stored text that isn't JSON is as good as nothing stored.
    return {}
  }
}

let chosen = load()
let current = validated(chosen)
// Whether the browser keeps what is chosen. One that blocks a site's data
// refuses, and a choice then lasts until the page is closed.
let isKept = true

// The look that was to be worn and could not be fetched, if any.
let unfetched: LookName | undefined

// The look the page wears: the one chosen, once it is fetched.
let wearing: LookName | undefined

// Whether the page is dark: as chosen, or as the system is. A look with a
// ground of its own has that one.
function isDark({ look, theme }: Settings): boolean {
  if (LOOKS[look].ground === 'light') return false
  return theme === 'dark' || (theme === 'system' && prefersDark.matches)
}

// Puts a look on the page with the other settings, where the stylesheets
// read them. A dark page is marked as such, so the drawn music can be
// turned over to match, and the bars of a phone's browser take the colour
// of the app's own.
function dress(look: LookName): void {
  const root = document.documentElement
  const dark = isDark({ ...current, look })
  root.style.colorScheme = dark ? 'dark' : 'light'
  root.toggleAttribute('data-dark', dark)
  root.dataset.look = look
  wearing = look
  // How it is printed is Riso's alone.
  if (look === 'riso') root.dataset.riso = current.riso
  else delete root.dataset.riso
  document
    .querySelector('meta[name=theme-color]')
    ?.setAttribute(
      'content',
      getComputedStyle(root).getPropertyValue('--chrome').trim(),
    )
}

// Puts the settings on the page, at once in the look it wears. Another look
// is put on once its stylesheet and its font are there, and the page wears
// the one before it until then.
// One that can't be fetched leaves it so, or a page that wears none yet in
// the first look, and `useUnfetchedLook` says it.
async function apply(): Promise<void> {
  const root = document.documentElement
  root.dataset.accent = current.accent
  root.dataset.paper = current.paper
  const { look } = current
  // The browser's own ground is the right one from the start.
  if (!root.dataset.look) {
    root.style.colorScheme = isDark(current) ? 'dark' : 'light'
  }
  let worn: LookName | undefined = look
  try {
    if (root.dataset.look !== look) await wearLook(look)
  } catch {
    worn = root.dataset.look
      ? LOOK_NAMES.find((name) => name === root.dataset.look)
      : await wearLook(FALLBACK).then(
          () => FALLBACK,
          () => undefined,
        )
  }
  // Another may have been chosen meanwhile.
  if (current.look !== look) return
  if (worn) dress(worn)
  unfetched = worn === look ? undefined : look
  for (const listener of listeners) listener()
}

// Resolves once the page first wears a look, or can't be given one.
export const dressed = apply()

// Sets one setting to one of its choices; anything else sets its default.
export function chooseSetting(key: keyof Settings, choice: string): void {
  // Read again first, so a choice made in another tab is kept.
  chosen = { ...(isKept ? load() : chosen), [key]: choice }
  current = validated(chosen)
  try {
    localStorage.setItem(KEY, JSON.stringify(chosen))
  } catch {
    isKept = false
  }
  changed()
}

function changed(): void {
  void apply()
  for (const listener of listeners) listener()
}

// The system's scheme is part of how the settings show. The page is dressed
// again, and whatever draws by the settings draws again, as a picture of a
// choice in Options does.
prefersDark.addEventListener('change', () => {
  current = { ...current }
  changed()
})

// A choice made in another tab shows in this one too.
window.addEventListener('storage', (event) => {
  if (event.key !== KEY) return
  chosen = load()
  current = validated(chosen)
  changed()
})

export function getSettings(): Settings {
  return current
}

// The attributes that dress an element as the page is dressed, with some
// of the settings changed: a picture of a choice in Options has them.
export function dressedAs(settings: Settings): Record<
  `data-${'look' | 'accent' | 'paper'}`,
  string
> & {
  'data-riso': Settings['riso'] | undefined
  'data-dark': true | undefined
} {
  return {
    'data-look': settings.look,
    'data-riso': settings.look === 'riso' ? settings.riso : undefined,
    'data-accent': settings.accent,
    'data-paper': settings.paper,
    'data-dark': isDark(settings) || undefined,
  }
}

// The settings the score is drawn with: the app's, but light where a dark
// theme is to leave the score on its paper.
export function ofTheScore(settings: Settings): Settings {
  return settings.darkScore === 'light'
    ? { ...settings, theme: 'light' }
    : settings
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, () => current)
}

// The look that was chosen and could not be fetched, while the page wears
// another.
export function useUnfetchedLook(): LookName | undefined {
  return useSyncExternalStore(subscribe, () => unfetched)
}

// The attributes that dress the score's sheet of paper, in the look the
// page wears. The sheet is dressed for itself, so that it can be light on a
// dark page.
export function useScoreDress(): Partial<ReturnType<typeof dressedAs>> {
  const settings = useSettings()
  const look = useSyncExternalStore(subscribe, () => wearing)
  return look ? dressedAs(ofTheScore({ ...settings, look })) : {}
}
