// The menus of pictures that the editing bar and the page open: what each has in
// it, by what a person wants, and which commands stand there.

import type { Command, Group } from './command.ts'
import { COMMANDS } from './commands.ts'
import type { Where } from './lookup.ts'

export type MenuName = 'marks' | 'measure' | 'start' | 'more'

export type Menu = {
  title: string
  // Its groups, each with its heading, or with none where it has one group.
  groups: { group: Group; heading?: string }[]
}

export const MENUS: Record<MenuName, Menu> = {
  marks: {
    title: 'Marks',
    groups: [
      { group: 'played', heading: 'How it is played' },
      { group: 'loud', heading: 'How loud' },
      { group: 'joined', heading: 'Held and joined' },
      { group: 'ornaments', heading: 'Ornaments' },
      { group: 'guitar', heading: 'On the string' },
      { group: 'fingers', heading: 'Fingers' },
      { group: 'words', heading: 'Words' },
      { group: 'octaves', heading: 'Octave lines' },
    ],
  },
  measure: {
    title: 'Measure',
    groups: [
      { group: 'measures', heading: 'Measures' },
      { group: 'signature', heading: 'From here on' },
      { group: 'speed', heading: 'How fast' },
      { group: 'repeats', heading: 'Repeats' },
      { group: 'jumps', heading: 'Where to go' },
    ],
  },
  // What the head of the first line says, which a press there opens.
  start: {
    title: 'Key, time, and instrument',
    groups: [{ group: 'signature' }, { group: 'instrument' }],
  },
  more: {
    title: 'Lengths, voices, and rests',
    groups: [{ group: 'more' }],
  },
}

// The popover that a menu opens in.
export function menuId(menu: MenuName): string {
  return `menu-${menu}`
}

// Whether a command is for the staff that the selection is on.
function isForStaff({ on }: Command, { instrument }: Where): boolean {
  return on === undefined || [on].flat().includes(instrument)
}

// Every command of a menu that is for the staff at hand.
export function commandsIn(menu: MenuName, where: Where): Command[] {
  return MENUS[menu].groups.flatMap(({ group }) => commandsOf(group, where))
}

// The commands of a group that are for the staff at hand, the common ones
// first.
export function commandsOf(group: Group, where: Where): Command[] {
  return COMMANDS.filter(
    (command) => command.group === group && isForStaff(command, where),
  ).toSorted((a, b) => Number(a.isRare ?? false) - Number(b.isRare ?? false))
}
