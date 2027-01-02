import type { Side } from './desk.ts'
import type { IconName } from './icons.tsx'
import type { MenuItem } from './Menu.tsx'

export type At = Side | 'float'

const PLACES: Record<At, { label: string; picture: IconName }> = {
  left: { label: 'Left', picture: 'panelLeft' },
  bottom: { label: 'Bottom', picture: 'panelFoot' },
  right: { label: 'Right', picture: 'panel' },
  float: { label: 'Float', picture: 'float' },
}

// How a window that can be moved stands, and what its menu does about it.
export type Standing = {
  at: At
  // Where it can stand, in the order that the menu has them.
  offered: readonly At[]
  // Whether it is as large as what is in it needs, and no size by hand.
  isFitting: boolean
  putAt: (at: At) => void
  fit: () => void
}

// What the menu on a window's title has of where the window stands: a picture
// of each place side by side, where it has more than one, and its size.
export function itemsOf(standing: Standing): MenuItem[] {
  const { at: now, offered, isFitting, putAt, fit } = standing
  const dock = {
    label: 'Dock',
    across: offered.map((at) => ({
      ...PLACES[at],
      isChosen: at === now,
      run: () => putAt(at),
    })),
  }
  return [
    ...(offered.length > 1 ? [dock] : []),
    {
      label: 'Fit to what is in it',
      picture: 'fit',
      ...(isFitting && { idle: 'It fits already' }),
      run: fit,
    },
  ]
}
