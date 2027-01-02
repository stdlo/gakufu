// How the app looks and works, as the user has set it on this device. Each
// setting is one choice from a short list, kept in the browser.

import { useSyncExternalStore } from 'react'
import {
  FALLBACK,
  LOOK_NAMES,
  LOOKS,
  SHEER_KINDS,
  wearLook,
  type LookName,
} from './looks.ts'
import { isAndroid, isHandheld } from './pointer.ts'

const OFFERED = {
  look: LOOK_NAMES,
  // How Riso is printed: with all of a press's slips and screens, or in
  // register, with less on the page.
  riso: ['full', 'simple'],
  // Which of its two kinds the see-through look is.
  sheer: SHEER_KINDS,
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
  // How the keys reach one note of a chord: by keys of their own, or by
  // the keys that go from staff to staff as well. Both are there to be
  // tried, until one is kept.
  chordKeys: ['own', 'staff'],
  // What the arrow keys do: what they do in other notation programs, or
  // what H, J, K, and L do. This too is there to be tried.
  arrows: ['notation', 'letters'],
  // Whether the browser's key to load the page again redoes too, as it does in
  // vim. It is there to be tried as well.
  redoKey: ['own', 'reload'],
  // Whether a finger changes the score by the circle of choices that opens
  // round it, or by the rows of tools at the foot. This is there to be tried
  // as well.
  circle: ['on', 'off'],
  // What a right click on the score opens: the menu of what it is on, or that
  // as the circle of choices.
  rightClick: ['menu', 'circle'],
  // The lower corner that the circle's own button stands in.
  thumb: ['right', 'left'],
  // Where the notes of a MIDI take go on a piano part: one staff, or both.
  hands: ['staff', 'hands'],
  // Whether the fingering says the names of the notes on the neck and the keys.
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
  [Key in keyof typeof OFFERED]: (typeof OFFERED)[Key][number]
}

export const CHOICES: {
  [Key in keyof Settings]: readonly Settings[Key][]
} = OFFERED

// The look a device starts in: a phone and a tablet in the one made after
// their own, which is Android's or iOS's, and a computer in the first.
function firstLook(): LookName {
  if (isAndroid()) return 'material'
  return isHandheld() ? 'sheer' : FALLBACK
}

const DEFAULTS: Settings = {
  look: firstLook(),
  riso: 'full',
  sheer: 'vellum',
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
  redoKey: 'own',
  circle: 'on',
  rightClick: 'menu',
  thumb: 'right',
  hands: 'staff',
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

// Takes a stored value for a setting where it is one of its choices.
function take<Key extends keyof Settings>(
  settings: Settings,
  key: Key,
  stored: unknown,
): void {
  const choices: readonly Settings[Key][] = CHOICES[key]
  settings[key] = choices.find((choice) => choice === stored) ?? settings[key]
}

const KEYS = Object.keys(CHOICES) as (keyof Settings)[]

// Settings from stored values, with anything missing or no longer
// offered replaced by its default.
function validated(stored: Record<string, unknown>): Settings {
  const settings = { ...DEFAULTS }
  for (const key of KEYS) take(settings, key, stored[key])
  return settings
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

// Where the colours the page wears are kept for its next start. The page's
// head reads them there before any script or stylesheet of the app is in.
const GROUND = 'gakufu.ground'

// Keeps the ground and the bar of the look that was put on. A ground that
// follows the system says for which scheme it is, so that a start under
// the other one leaves the ground to the browser.
function keepGround(look: LookName, dark: boolean, chrome: string): void {
  const root = document.documentElement
  const followsSystem =
    LOOKS[look].ground === 'either' && current.theme === 'system'
  const ground = {
    desk: getComputedStyle(root).getPropertyValue('--desk').trim(),
    chrome,
    scheme: followsSystem ? (dark ? 'dark' : 'light') : undefined,
  }
  try {
    localStorage.setItem(GROUND, JSON.stringify(ground))
  } catch {
    // A browser that keeps nothing starts on its own ground.
  }
}

// Puts a look on the page with the other settings, where the stylesheets
// read them. A dark page is marked as such, so the drawn music can be
// turned over to match, and the bars of a phone's browser and the bar of
// the installed window take the colour of the app's own.
function dress(look: LookName): void {
  const root = document.documentElement
  const dark = isDark({ ...current, look })
  root.style.colorScheme = dark ? 'dark' : 'light'
  root.toggleAttribute('data-dark', dark)
  root.dataset.look = look
  wearing = look
  // How it is printed is Riso's alone, and its kind the see-through look's.
  if (look === 'riso') root.dataset.riso = current.riso
  else delete root.dataset.riso
  if (look === 'sheer') root.dataset.sheer = current.sheer
  else delete root.dataset.sheer
  const worn = getComputedStyle(root)
  const chrome = worn.getPropertyValue('--chrome').trim()
  const titleBar = worn.getPropertyValue('--title-bar').trim()
  for (const bar of document.querySelectorAll<HTMLMetaElement>(
    'meta[name=theme-color]',
  )) {
    bar.content = bar.media ? titleBar : chrome
  }
  // The ground the head painted gives way to the stylesheet's.
  root.style.removeProperty('background-color')
  keepGround(look, dark, chrome)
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
  const { look, sheer } = current
  // The browser's own ground is the right one from the start.
  if (!root.dataset.look) {
    root.style.colorScheme = isDark(current) ? 'dark' : 'light'
  }
  let worn: LookName | undefined = look
  try {
    const isWorn =
      root.dataset.look === look &&
      (look !== 'sheer' || root.dataset.sheer === sheer)
    if (!isWorn) await wearLook(look, sheer)
  } catch {
    worn = root.dataset.look
      ? LOOK_NAMES.find((name) => name === root.dataset.look)
      : await wearLook(FALLBACK, sheer).then(
          () => FALLBACK,
          () => undefined,
        )
  }
  // Another may have been chosen meanwhile.
  if (current.look !== look || current.sheer !== sheer) return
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
  'data-sheer': Settings['sheer'] | undefined
  'data-dark': true | undefined
} {
  return {
    'data-look': settings.look,
    'data-riso': settings.look === 'riso' ? settings.riso : undefined,
    'data-sheer': settings.look === 'sheer' ? settings.sheer : undefined,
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
