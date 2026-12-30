// The commands for the marks of a guitarist's fretting hand.

import type { Legato, SlideWay } from '@gakufu/core'
import type { Command } from './command.ts'
import { bend, bendTyped, legato, slideAlone } from './guitarChanges.ts'

const LEGATOS: [Legato, string, string, string][] = [
  ['hammerOn', 'Hammer-on', 'hammer', 'h ligado slur up fret'],
  ['pullOff', 'Pull-off', 'pull', 'p ligado slur down fret'],
  ['slide', 'Slide to the next note', 'slide', 'glissando along the string'],
]

const SLIDES: ['slideIn' | 'slideOut', SlideWay, string, string][] = [
  ['slideIn', 'up', 'Slide up into the note', 'slide in up'],
  ['slideIn', 'down', 'Slide down into the note', 'slide in down'],
  ['slideOut', 'up', 'Slide up off the note', 'slide out up'],
  ['slideOut', 'down', 'Slide down off the note', 'slide out down'],
]

// What every mark of a guitar's note has in common.
const ON_A_GUITAR = { kind: 'marks', button: 'marks', on: 'guitar' } as const

export const GUITAR_COMMANDS: Command[] = [
  ...LEGATOS.map(([legatoKind, title, said, words]): Command => ({
    ...ON_A_GUITAR,
    title,
    words,
    said,
    edit: (editor) => legato(editor, legatoKind),
  })),
  ...SLIDES.map(([end, way, title, said]): Command => ({
    ...ON_A_GUITAR,
    title,
    words: 'scoop doit fall from below above glissando',
    said,
    edit: (editor) => slideAlone(editor, end, way),
  })),
  {
    ...ON_A_GUITAR,
    title: 'Bend',
    words: 'push string full half quarter tone release pre-bend',
    typed: 'bend',
    ask: 'How far: “full”, “1/2”, “1/4”. Add “release” or “pre”.',
    answered: bendTyped,
    unanswered: 'Remove the bend',
    edit: bend,
  },
]
