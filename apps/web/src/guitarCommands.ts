// The commands for the marks of a guitarist's fretting hand.

import type { Legato } from '@gakufu/core'
import type { Command } from './command.ts'
import { legato } from './guitarChanges.ts'

const LEGATOS: [Legato, string, string, string][] = [
  ['hammerOn', 'Hammer-on', 'hammer', 'h ligado slur up fret'],
  ['pullOff', 'Pull-off', 'pull', 'p ligado slur down fret'],
  ['slide', 'Slide to the next note', 'slide', 'glissando along the string'],
]

export const GUITAR_COMMANDS: Command[] = LEGATOS.map(
  ([kind, title, said, words]): Command => ({
    kind: 'marks',
    button: 'marks',
    on: 'guitar',
    title,
    words,
    said,
    edit: (editor) => legato(editor, kind),
  }),
)
