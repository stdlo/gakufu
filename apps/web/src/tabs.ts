// The five tabs of the keyboard that the score is written with: what each writes,
// and which one is on.

import type { Mode } from './editor.ts'

export type Tab = 'notes' | 'lyrics' | 'chords' | 'fingers' | 'marks'

export const TABS: { tab: Tab; word: string }[] = [
  { tab: 'notes', word: 'Notes' },
  { tab: 'lyrics', word: 'Words' },
  { tab: 'chords', word: 'Chords' },
  { tab: 'fingers', word: 'Fingers' },
  { tab: 'marks', word: 'Marks' },
]

// The tab that is on, or none while nothing is written with the keyboard.
export function tabOf(mode: Mode): Tab | undefined {
  switch (mode.name) {
    case 'normal':
      return mode.marking ? 'marks' : undefined
    case 'view':
    case 'measures':
      return undefined
    default:
      return mode.name
  }
}
