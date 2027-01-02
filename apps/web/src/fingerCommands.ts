// The keys of Fingers mode, which are those of the staff's instrument.

import {
  FRETTING_FINGERS,
  KEYBOARD_FINGERS,
  PLUCKING_FINGERS,
} from '@gakufu/core'
import type { Command } from './command.ts'
import {
  removeFingers,
  skipFinger,
  toggleOtherSide,
  typeFinger,
  typePluck,
} from './fingers.ts'

export const FINGER_COMMANDS: Command[] = [
  ...KEYBOARD_FINGERS.map((finger): Command => ({
    kind: 'fingers',
    button: 'more',
    id: `finger-${finger}`,
    in: 'fingers',
    on: 'piano',
    title: `Finger ${finger}`,
    key: String(finger),
    hint: 'a finger',
    edit: (editor) => typeFinger(editor, finger),
  })),
  {
    kind: 'fingers',
    button: 'more',
    id: 'otherSide',
    in: 'fingers',
    on: 'piano',
    title: 'Next finger, other side',
    byTouch: 'Other side',
    words: 'number of the staff',
    key: '~',
    // On some keyboards ~ waits for a letter to stand on. X is for the
    // hand that crosses.
    alsoKey: 'X',
    hint: 'the other side',
    edit: toggleOtherSide,
  },
  ...FRETTING_FINGERS.map((finger): Command => ({
    kind: 'fingers',
    button: 'more',
    id: `fret-${finger}`,
    in: 'fingers',
    on: 'guitar',
    title: finger === 0 ? 'Open string' : `Fretting finger ${finger}`,
    key: String(finger),
    hint: 'a fretting finger',
    edit: (editor) => typeFinger(editor, finger),
  })),
  ...PLUCKING_FINGERS.map((pluck): Command => ({
    kind: 'fingers',
    button: 'more',
    id: `pluck-${pluck}`,
    in: 'fingers',
    on: 'guitar',
    title: `Plucking finger ${pluck}`,
    key: pluck.toUpperCase(),
    hint: 'a plucking finger',
    edit: (editor) => typePluck(editor, pluck),
  })),
  {
    kind: 'fingers',
    button: 'more',
    id: 'noFinger',
    in: 'fingers',
    on: ['piano', 'guitar'],
    title: 'No finger for this note',
    byTouch: 'None',
    key: '-',
    hint: 'none',
    edit: skipFinger,
  },
  {
    kind: 'fingers',
    button: 'more',
    id: 'removeFingers',
    in: 'fingers',
    on: ['piano', 'guitar'],
    title: 'Remove the note’s fingers',
    key: 'Backspace',
    hint: 'removes them',
    edit: removeFingers,
  },
]
