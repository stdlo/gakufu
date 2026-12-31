// Where the button of each command stands, in the words of Help.

import type { Command, Place, TouchPlace } from './command.ts'
import type { ModeName } from './editor.ts'
import { buttonWord, commandById } from './lookup.ts'
import { pressedBy } from './pointer.ts'
import { getSettings } from './settings.ts'

// Where a button stands, as Help says it.
const PLACE_WORD: Record<Place, string> = {
  top: 'top bar',
  piano: 'title of the piano’s window',
  edit: 'editing bar',
  more: '“More” on the editing bar',
  under: 'bar that a click on the music opens',
  measure: '“Measure” on the editing bar',
  score: '“This score” in Options',
  marks: '“Marks” on the editing bar',
  octaves: '“Octave lines” in “More”',
  rests: '“Rests” on the bar that a click on the music opens',
  transpose: '“Transpose” in “More”',
  help: 'Help',
}

// The same for a finger, of what it has while viewing.
const PLACE_BY_TOUCH: Partial<Record<Place | TouchPlace, string>> = {
  bar: 'bar under the page',
  touched: 'on a note you tap',
  score: '“This score” in Options',
  options: 'the foot of Options',
  help: 'Help',
  piano: 'title of the piano',
}

// The menus in the list of what else a finger can do.
const MENU_IN_LIST: Partial<Record<Place | TouchPlace, string>> = {
  measure: 'Measure',
  marks: 'Marks',
  octaves: 'Octave lines',
  transpose: 'Transpose',
}

// What is on the bar at the foot with the circle of choices, too.
const BESIDE_CIRCLE = ['up', 'down', 'undo', 'piano', 'view']

function hasCircle(): boolean {
  return getSettings().circle === 'on'
}

// What opens the list of what else a finger can do: a choice of the circle, or
// a button of each kit.
export function listOpener(): string {
  return hasCircle() ? '“More”' : '“+”'
}

// How a finger comes to a kit, named by its mode.
function wayToKit(mode: ModeName): string {
  if (mode === 'normal') return 'after “Change” on a note'
  return `after “${buttonWord(commandById(mode))}” in ${listOpener()}`
}

// Where a finger finds a tool of a kit: in the kit, or round what it holds,
// where the circle is what changes notes and measures.
function placeInKit(mode: ModeName, { id = '' }: Command): string {
  if (hasCircle() && !BESIDE_CIRCLE.includes(id)) {
    if (mode === 'normal') return 'round a note you hold'
    if (mode === 'measures') return 'round a measure you hold'
  }
  return wayToKit(mode)
}

// Where a finger finds a command: its button, the nearest to a note first, or
// else the search, which finds every one. A move that only some kits have a
// button for is a tap on the page.
function placeByTouch(command: Command): string | undefined {
  const { button, kits = [], touch, kind } = command
  const own = touch && PLACE_BY_TOUCH[touch]
  if (own) return own
  if (kits.includes('normal')) return placeInKit('normal', command)
  const modes = [command.in ?? 'any'].flat()
  const isAtNote = modes.includes('any') || modes.includes('normal')
  if (touch && isAtNote) {
    return hasCircle() ? '“More” round a note you hold' : '“+” while changing'
  }
  const [kit] = kits
  if (kit) return kind === 'moving' ? undefined : placeInKit(kit, command)
  if (button) {
    if (PLACE_BY_TOUCH[button]) return PLACE_BY_TOUCH[button]
    const menu = MENU_IN_LIST[button]
    if (menu) return `“${menu}” in ${listOpener()}`
  }
  if (modes.includes('view')) return '“Commands” in Options'
  const [mode] = modes
  if (touch && mode === 'measures' && hasCircle()) {
    return '“More” round a measure you hold'
  }
  const list = listOpener()
  const place = touch ? list : `“Everything else” in ${list}`
  return isAtNote || !mode || mode === 'any'
    ? place
    : `${place}, ${wayToKit(mode)}`
}

// Where a command's button stands, as Help says it.
export function placeInWords(command: Command): string | undefined {
  if (pressedBy() === 'touch') return placeByTouch(command)
  return command.button && PLACE_WORD[command.button]
}

// Several commands that are told in one place, with those a finger has nearest
// to a note first: in its kit.
export function nearestFirst(commands: Command[]): Command[] {
  if (pressedBy() === 'keys') return commands
  const isNear = ({ kits }: Command) =>
    Number(kits?.includes('normal') ?? false)
  return commands.toSorted((a, b) => isNear(b) - isNear(a))
}
