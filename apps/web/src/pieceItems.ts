// What is done with a whole piece, whatever kind it is, in one order and by one
// name each: it is given away as a link or as a file, something else is made of
// it, or a second one is made.

import type { MenuChoice, SheetItem } from './Menu.tsx'

export const TURN_INTO = 'Turn into…'

export function pieceItems(of: {
  share?: () => void
  // The files it is made into, and the other things.
  copies: MenuChoice[]
  turns: MenuChoice[]
  duplicate?: (() => void) | undefined
}): SheetItem[] {
  const { share, copies, turns, duplicate } = of
  const items: (SheetItem | undefined)[] = [
    share && { label: 'Share', picture: 'share', run: share },
    { label: 'Save a copy as…', picture: 'import', holds: copies },
    turns.length > 0
      ? { label: TURN_INTO, picture: 'turnInto', holds: turns }
      : undefined,
    duplicate && { label: 'Duplicate', picture: 'copy', run: duplicate },
  ]
  return items
    .filter((item) => item !== undefined)
    .map((item) => ({ ...item, isTile: true }))
}
