// The keys of the box that lyrics and chord symbols are typed in.

import { TEXT_BOXES, type Command } from './command.ts'
import { toNormal } from './modes.ts'

export const TEXT_BOX_COMMANDS: Command[] = [
  {
    in: 'lyrics',
    kind: 'lyrics',
    isForOneWord: true,
    title: 'Keep word, next note',
    key: ' ',
    hint: 'the next note',
    box: 'next',
  },
  {
    in: 'lyrics',
    kind: 'lyrics',
    title: 'Keep words, next note',
    key: 'Tab',
    hint: 'the next note',
    box: 'next',
  },
  {
    in: 'lyrics',
    kind: 'lyrics',
    isForOneWord: true,
    title: 'Carry word on with a hyphen',
    key: '-',
    hint: 'carries the word on',
    box: 'hyphen',
  },
  {
    in: 'lyrics',
    kind: 'lyrics',
    title: 'Next verse',
    key: 'ArrowDown',
    hint: 'the next verse',
    box: 'verseDown',
  },
  {
    kind: 'lyrics',
    in: 'lyrics',
    title: 'Previous verse',
    key: 'ArrowUp',
    box: 'verseUp',
  },
  {
    in: 'chords',
    kind: 'chords',
    title: 'Keep symbol, next note',
    key: 'Tab',
    hint: 'the next note',
    box: 'next',
  },
  {
    in: 'chords',
    kind: 'chords',
    title: 'Empty box: next note',
    key: ' ',
    box: 'next',
  },
  {
    in: TEXT_BOXES,
    kind: 'lyrics',
    title: 'Keep text, note before',
    key: 'Shift+Tab',
    box: 'previous',
  },
  {
    in: TEXT_BOXES,
    kind: 'lyrics',
    title: 'Empty box: note before',
    key: 'Backspace',
    box: 'back',
  },
  {
    in: TEXT_BOXES,
    kind: 'lyrics',
    title: 'Keep text, back to Normal',
    key: 'Escape',
    alsoKey: 'Enter',
    hint: 'keeps it, back to Normal',
    box: 'keep',
    edit: toNormal,
  },
]
