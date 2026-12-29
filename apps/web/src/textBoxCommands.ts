// The keys of the box that lyrics and chord symbols are typed in.

import { TEXT_BOXES, type Command } from './command.ts'
import { toNormal } from './modes.ts'

export const TEXT_BOX_COMMANDS: Command[] = [
  {
    in: 'lyrics',
    kind: 'lyrics',
    isForOneWord: true,
    title: 'Keep the word and go to the next note, unless several are there',
    key: ' ',
    hint: 'the next note',
    box: 'next',
  },
  {
    in: 'lyrics',
    kind: 'lyrics',
    title: 'Keep the words and go to the next note',
    key: 'Tab',
    hint: 'the next note',
    box: 'next',
  },
  {
    in: 'lyrics',
    kind: 'lyrics',
    isForOneWord: true,
    title: 'Carry the word on to the next note with a hyphen',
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
    title: 'Keep the symbol and go to the next note',
    key: 'Tab',
    hint: 'the next note',
    box: 'next',
  },
  {
    in: 'chords',
    kind: 'chords',
    title: 'From an empty box, go to the next note',
    key: ' ',
    box: 'next',
  },
  {
    in: TEXT_BOXES,
    kind: 'lyrics',
    title: 'Keep the text and go to the note before',
    key: 'Shift+Tab',
    box: 'previous',
  },
  {
    in: TEXT_BOXES,
    kind: 'lyrics',
    title: 'In an empty box, go back to the note before',
    key: 'Backspace',
    box: 'back',
  },
  {
    in: TEXT_BOXES,
    kind: 'lyrics',
    title: 'Keep the text and go back to Normal',
    key: 'Escape',
    alsoKey: 'Enter',
    hint: 'keeps it, back to Normal',
    box: 'keep',
    edit: toNormal,
  },
]
