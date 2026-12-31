// Where the button of each command stands, in the words of Help.

import type { Command, Place, TouchPlace } from './command.ts'
import type { ModeName } from './editor.ts'
import { buttonWord, commandById } from './lookup.ts'
import { pressedBy } from './pointer.ts'

// Where a button stands, as Help says it.
const PLACE_WORD: Record<Place, string> = {
  top: 'top bar',
  edit: 'editing bar',
  more: '“More” on the editing bar',
  under: 'bar that a click on the music opens',
  measure: '“Measure” on the editing bar',
  score: '“This score” on the top bar',
  marks: '“Marks” on the editing bar',
  octaves: '“Octave lines” in “More”',
  rests: '“Rests” on the bar that a click on the music opens',
  transpose: '“Transpose” in “More”',
  help: 'Help',
}

// The same for a finger, of what it has while viewing, and of the menus that
// “+” opens.
const PLACE_BY_TOUCH: Partial<Record<Place | TouchPlace, string>> = {
  bar: 'bar under the page',
  touched: 'on a note you tap',
  score: '“This score” under the page',
  help: 'Help',
  measure: '“Measure” in “+”',
  marks: '“Marks” in “+”',
  octaves: '“Octave lines” in “+”',
  transpose: '“Transpose” in “+”',
}

// How a finger comes to a kit, named by its mode.
function wayToKit(mode: ModeName): string {
  if (mode === 'normal') return 'after “Change” on a note'
  return `after “${buttonWord(commandById(mode))}” in “+”`
}

// Where a finger finds a command: its button, the nearest to a note first, or
// else the search, which finds every one. A move that only some kits have a
// button for is a tap on the page.
function placeByTouch(command: Command): string | undefined {
  const { button, kits = [], touch, kind } = command
  const own = touch && PLACE_BY_TOUCH[touch]
  if (own) return own
  if (kits.includes('normal')) return wayToKit('normal')
  const modes = [command.in ?? 'any'].flat()
  const isAtNote = modes.includes('any') || modes.includes('normal')
  if (touch && isAtNote) return '“+” while changing'
  const [kit] = kits
  if (kit) return kind === 'moving' ? undefined : wayToKit(kit)
  const menu = button && PLACE_BY_TOUCH[button]
  if (menu) return menu
  if (modes.includes('view')) return '“Commands” in “This score”'
  const place = touch ? '“+”' : '“Everything else” in “+”'
  const [mode] = modes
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
