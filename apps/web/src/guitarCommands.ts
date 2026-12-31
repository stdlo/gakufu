// The commands for the marks of a guitarist's fretting hand.

import type { Legato, SlideWay } from '@gakufu/core'
import type { Command } from './command.ts'
import {
  bend,
  bendTyped,
  hasSlide,
  isLedBy,
  legato,
  slideAlone,
} from './guitarChanges.ts'
import {
  bendPicture,
  HAMMER_PICTURE,
  PULL_PICTURE,
  SLIDE_PICTURE,
  slideAlonePicture,
  type Picture,
} from './pictures.ts'

type Led = Pick<Command, 'name' | 'title' | 'typed' | 'words' | 'picture'> & {
  legatoKind: Legato
}

const LEGATOS: Led[] = [
  {
    legatoKind: 'hammerOn',
    title: 'Hammer-on',
    typed: 'hammer',
    words: 'h ligado slur up fret',
    picture: HAMMER_PICTURE,
  },
  {
    legatoKind: 'pullOff',
    title: 'Pull-off',
    typed: 'pull',
    words: 'p ligado slur down fret',
    picture: PULL_PICTURE,
  },
  {
    legatoKind: 'slide',
    name: 'Slide',
    title: 'Slide to the next note',
    typed: 'slide',
    words: 'glissando along the string',
    picture: SLIDE_PICTURE,
  },
]

type Slid = Required<Pick<Command, 'name' | 'title' | 'typed'>> & {
  end: 'slideIn' | 'slideOut'
  way: SlideWay
}

const SLIDES: Slid[] = [
  {
    end: 'slideIn',
    way: 'up',
    name: 'Slide up into',
    title: 'Slide up into the note',
    typed: 'slide in up',
  },
  {
    end: 'slideIn',
    way: 'down',
    name: 'Slide down into',
    title: 'Slide down into the note',
    typed: 'slide in down',
  },
  {
    end: 'slideOut',
    way: 'up',
    name: 'Slide up off',
    title: 'Slide up off the note',
    typed: 'slide out up',
  },
  {
    end: 'slideOut',
    way: 'down',
    name: 'Slide down off',
    title: 'Slide down off the note',
    typed: 'slide out down',
  },
]

// How far a bend goes, and what is done with it, as it is typed.
const BENDS: [answer: string, name: string, picture: Picture][] = [
  ['full', 'A whole tone', bendPicture('full')],
  ['1/2', 'A semitone', bendPicture('½')],
  ['1/4', 'A quarter tone', bendPicture('¼')],
  ['full release', 'Bend and let go', bendPicture('full', 'released')],
  ['pre full', 'Bent before it sounds', bendPicture('full', 'before')],
]

// What every mark of a guitar's note has in common.
const ON_A_GUITAR = {
  kind: 'marks',
  button: 'marks',
  group: 'guitar',
  on: 'guitar',
} as const

export const GUITAR_COMMANDS: Command[] = [
  ...LEGATOS.map(({ legatoKind, ...said }): Command => ({
    ...ON_A_GUITAR,
    ...said,
    isInForce: (editor) => isLedBy(editor, legatoKind),
    edit: (editor) => legato(editor, legatoKind),
  })),
  ...SLIDES.map(({ end, way, ...said }): Command => ({
    ...ON_A_GUITAR,
    ...said,
    isRare: true,
    words: 'scoop doit fall from below above glissando',
    picture: slideAlonePicture(end, way),
    isInForce: (editor) => hasSlide(editor, end, way),
    edit: (editor) => slideAlone(editor, end, way),
  })),
  {
    ...ON_A_GUITAR,
    title: 'Bend',
    words: 'push string full half quarter tone release pre-bend',
    ask: 'How far: “full”, “1/2”, “1/4”. Add “release” or “pre”.',
    picture: bendPicture('full'),
    answers: () =>
      BENDS.map(([answer, name, picture]) => ({ answer, name, picture })),
    answered: bendTyped,
    unanswered: 'Remove the bend',
    edit: bend,
  },
]
