// The marks that a note is given: how it is played, how loud, how it is held
// and joined to the next, its ornaments, its fingers, and words by it.

import {
  DYNAMICS,
  eventAt,
  partAt,
  setDynamic,
  type Articulation,
  type Dynamic,
  type OrnamentKind,
} from '@gakufu/core'
import {
  articulate,
  finger,
  fingerTyped,
  hold,
  isArticulated,
  isHeld,
} from './changes.ts'
import type { Answer, Command } from './command.ts'
import { apply, partAtSelection, type Editor, type ModeName } from './editor.ts'
import {
  arpeggio,
  breakAfter,
  glissando,
  hasBreakAfter,
  isGliding,
  isSpread,
  tremolo,
  tremoloBetween,
  tremoloTyped,
} from './figureChanges.ts'
import { grace, graceAnswers, graceTyped } from './graceChanges.ts'
import { GUITAR_COMMANDS } from './guitarCommands.ts'
import {
  bringOut,
  circleFinger,
  isBroughtOut,
  isFingerCircled,
  isInParentheses,
  parentheses,
} from './noteMarkChanges.ts'
import {
  hasOrnament,
  hasTrillLine,
  ornament,
  ornamentSign,
  ornamentSignTyped,
  trillLine,
} from './ornamentChanges.ts'
import {
  afterNote,
  arpeggioPicture,
  CIRCLED_FINGER_PICTURE,
  dynamicPicture,
  fingerPicture,
  glissandoPicture,
  gracePicture,
  LARGER_HEAD_PICTURE,
  ornamentSignPicture,
  overNote,
  PARENTHESES_PICTURE,
  RHYTHM_SLASHES_PICTURE,
  SIGN,
  SLASHES_PICTURE,
  tremoloBetweenPicture,
  tremoloPicture,
  TRILL_LINE_PICTURE,
  wordsAtNotePicture,
} from './pictures.ts'
import {
  isSlashed,
  isSlashedInRhythm,
  rhythmSlashes,
  slashes,
} from './slashChanges.ts'
import { words, wordsAt } from './wordChanges.ts'

// What is done to a run of notes, or to whole measures.
const OVER_SELECTION: ModeName[] = ['normal', 'measures']

const MARK = { kind: 'marks', button: 'marks' } as const

type Played = Pick<Command, 'title' | 'key' | 'typed' | 'words' | 'isRare'> & {
  articulation: Articulation
}

const ARTICULATIONS: Played[] = [
  {
    articulation: 'staccato',
    title: 'Staccato',
    words: 'short dot detached bouncy',
    key: 'Shift+S',
  },
  {
    articulation: 'accent',
    title: 'Accent',
    words: 'stronger hit stress emphasis wedge',
    key: 'Shift+V',
  },
  {
    articulation: 'tenuto',
    title: 'Tenuto',
    words: 'full length long line hold dash',
    key: 'Shift+N',
  },
  {
    articulation: 'marcato',
    title: 'Marcato',
    words: 'strong accent hat stress',
    key: 'Shift+O',
  },
  {
    articulation: 'staccatissimo',
    title: 'Staccatissimo',
    words: 'wedge very short detached',
    isRare: true,
  },
]

// What each dynamic is in plain words, and what else it is called.
const LOUDNESS: Record<Dynamic, Pick<Command, 'name' | 'words' | 'isRare'>> = {
  ppp: {
    name: 'As soft as can be',
    words: 'pianississimo softer quiet',
    isRare: true,
  },
  pp: { name: 'Very soft', words: 'pianissimo softer quiet' },
  p: { name: 'Soft', words: 'piano softer quiet' },
  mp: { name: 'Fairly soft', words: 'mezzo piano medium softer quiet' },
  mf: { name: 'Fairly loud', words: 'mezzo forte medium louder' },
  f: { name: 'Loud', words: 'forte louder' },
  ff: { name: 'Very loud', words: 'fortissimo louder' },
  fff: {
    name: 'As loud as can be',
    words: 'fortississimo louder',
    isRare: true,
  },
  fp: { name: 'Loud, then soft', words: 'fortepiano', isRare: true },
  sf: { name: 'Suddenly loud (sf)', words: 'sforzando accent', isRare: true },
  sfz: { name: 'Suddenly loud (sfz)', words: 'sforzando accent', isRare: true },
  fz: { name: 'Suddenly loud (fz)', words: 'forzando accent', isRare: true },
  rfz: { name: 'Pressing on', words: 'rinforzando stronger', isRare: true },
}

function hasDynamic(editor: Editor, dynamic: Dynamic): boolean {
  const head = editor.selection?.head
  return head !== undefined && eventAt(editor.score, head).dynamic === dynamic
}

function toggleDynamic(editor: Editor, dynamic: Dynamic): Editor {
  const head = editor.selection?.head
  if (!head) return editor
  const has = hasDynamic(editor, dynamic)
  return apply(editor, (score) =>
    setDynamic(score, head, has ? undefined : dynamic),
  )
}

type Ornamented = Pick<Command, 'title' | 'knownAs' | 'words' | 'isRare'> & {
  ornamentKind: OrnamentKind
}

const ORNAMENTS: Ornamented[] = [
  {
    ornamentKind: 'trill',
    title: 'Trill',
    knownAs: 'tr',
    words: 'tr shake ornament fast two notes',
  },
  { ornamentKind: 'mordent', title: 'Mordent', words: 'lower ornament stroke' },
  {
    ornamentKind: 'turn',
    title: 'Turn',
    words: 'gruppetto ornament round',
  },
  {
    ornamentKind: 'invertedMordent',
    title: 'Inverted mordent',
    words: 'upper short trill ornament',
    isRare: true,
  },
  {
    ornamentKind: 'invertedTurn',
    title: 'Inverted turn',
    words: 'gruppetto ornament',
    isRare: true,
  },
]

const STROKES: Answer[] = [1, 2, 3].map((strokes) => ({
  answer: String(strokes),
  name: strokes === 1 ? '1 stroke' : `${strokes} strokes`,
}))

// The fingers that a note on the instrument at hand can have.
function fingerAnswers(editor: Editor): Answer[] {
  const { instrument } = partAt(editor.score, partAtSelection(editor))
  const fingers =
    instrument === 'guitar'
      ? ['0', '1', '2', '3', '4', 'p', 'i', 'm', 'a']
      : ['1', '2', '3', '4', '5']
  return fingers.map((one) => ({
    answer: one,
    name: one === '0' ? 'Open string' : `Finger ${one}`,
    picture: fingerPicture(one),
  }))
}

function wordAnswers(common: [answer: string, meaning: string][]): Answer[] {
  return common.map(([answer, meaning]) => ({
    answer,
    name: answer,
    meaning,
  }))
}

export const NOTE_MARK_COMMANDS: Command[] = [
  ...ARTICULATIONS.map(({ articulation, ...played }): Command => ({
    ...MARK,
    group: 'played',
    ...played,
    picture: overNote(SIGN[articulation]),
    isInForce: (editor) => isArticulated(editor, articulation),
    edit: (editor) => articulate(editor, articulation),
  })),
  {
    ...MARK,
    group: 'played',
    isRare: true,
    title: 'Parentheses',
    words: 'silent silently held down brackets ghost note head',
    picture: PARENTHESES_PICTURE,
    isInForce: isInParentheses,
    edit: parentheses,
  },
  {
    ...MARK,
    group: 'played',
    isRare: true,
    name: 'Bring out',
    title: 'Bring out: a larger head',
    words: 'melody voicing bold big note of a chord',
    typed: 'bring out',
    picture: LARGER_HEAD_PICTURE,
    isInForce: isBroughtOut,
    edit: bringOut,
  },
  {
    ...MARK,
    group: 'played',
    isRare: true,
    in: OVER_SELECTION,
    title: 'Slashes on the beat',
    words: 'strum comp chords make up rhythm lead sheet',
    typed: 'slashes',
    picture: SLASHES_PICTURE,
    isInForce: isSlashed,
    edit: slashes,
  },
  {
    ...MARK,
    group: 'played',
    isRare: true,
    in: OVER_SELECTION,
    title: 'Slashes in this rhythm',
    words: 'rhythmic slash strum comp chords stems hits',
    typed: 'rhythm slashes',
    picture: RHYTHM_SLASHES_PICTURE,
    isInForce: isSlashedInRhythm,
    edit: rhythmSlashes,
  },
  ...DYNAMICS.map((dynamic): Command => ({
    ...MARK,
    group: 'loud',
    title: `Dynamic: ${dynamic}`,
    ...LOUDNESS[dynamic],
    words: `${LOUDNESS[dynamic].name} ${LOUDNESS[dynamic].words} dynamics volume`,
    typed: dynamic,
    picture: dynamicPicture(dynamic),
    isInForce: (editor) => hasDynamic(editor, dynamic),
    edit: (editor) => toggleDynamic(editor, dynamic),
  })),
  {
    ...MARK,
    group: 'joined',
    title: 'Fermata',
    knownAs: 'hold',
    words: 'pause hold longer stop eye',
    key: 'Shift+Y',
    picture: overNote(SIGN.fermata),
    isInForce: isHeld,
    edit: hold,
  },
  {
    ...MARK,
    group: 'joined',
    title: 'Breath mark',
    words: 'comma breathe phrase lift',
    typed: 'breath',
    picture: afterNote(SIGN.breath),
    isInForce: (editor) => hasBreakAfter(editor, 'breath'),
    edit: (editor) => breakAfter(editor, 'breath'),
  },
  {
    ...MARK,
    group: 'joined',
    title: 'Arpeggio',
    words: 'spread rolled broken chord wavy line strum',
    picture: arpeggioPicture('up'),
    isInForce: (editor) => isSpread(editor, 'up'),
    edit: (editor) => arpeggio(editor, 'up'),
  },
  {
    ...MARK,
    group: 'joined',
    title: 'Glissando',
    words: 'slide line gliss portamento',
    picture: glissandoPicture('straight'),
    isInForce: (editor) => isGliding(editor, 'straight'),
    edit: (editor) => glissando(editor, 'straight'),
  },
  {
    ...MARK,
    group: 'joined',
    isRare: true,
    title: 'Caesura',
    words: 'railroad tracks break pause cut',
    picture: afterNote(SIGN.caesura),
    isInForce: (editor) => hasBreakAfter(editor, 'caesura'),
    edit: (editor) => breakAfter(editor, 'caesura'),
  },
  {
    ...MARK,
    group: 'joined',
    isRare: true,
    title: 'Arpeggio downwards',
    words: 'spread rolled broken chord arrow down',
    typed: 'arpeggio down',
    picture: arpeggioPicture('down'),
    isInForce: (editor) => isSpread(editor, 'down'),
    edit: (editor) => arpeggio(editor, 'down'),
  },
  {
    ...MARK,
    group: 'joined',
    isRare: true,
    title: 'Wavy glissando',
    words: 'slide line gliss',
    picture: glissandoPicture('wavy'),
    isInForce: (editor) => isGliding(editor, 'wavy'),
    edit: (editor) => glissando(editor, 'wavy'),
  },
  {
    ...MARK,
    group: 'ornaments',
    title: 'Grace notes',
    words: 'small acciaccatura crushed ornament before the beat',
    typed: 'grace',
    ask: 'Small notes before the beat, as “d” or “c# d slur”.',
    picture: gracePicture([1], true),
    answers: (editor) => graceAnswers(editor, 'slashed'),
    answered: (editor) => graceTyped(editor, 'slashed'),
    unanswered: 'Remove the grace notes',
    edit: (editor, answer) => grace(editor, answer, 'slashed'),
  },
  {
    ...MARK,
    group: 'ornaments',
    title: 'Appoggiatura',
    words: 'small grace notes leaning ornament on the beat',
    ask: 'Small notes on the beat, as “d” or “c# d slur”.',
    picture: gracePicture([1], false),
    answers: (editor) => graceAnswers(editor, 'plain'),
    answered: (editor) => graceTyped(editor, 'plain'),
    unanswered: 'Remove the appoggiatura',
    edit: (editor, answer) => grace(editor, answer, 'plain'),
  },
  ...ORNAMENTS.map(({ ornamentKind, ...said }): Command => ({
    ...MARK,
    group: 'ornaments',
    ...said,
    picture: overNote(SIGN[ornamentKind]),
    isInForce: (editor) => hasOrnament(editor, ornamentKind),
    edit: (editor) => ornament(editor, ornamentKind),
  })),
  {
    ...MARK,
    group: 'ornaments',
    isRare: true,
    title: 'Wavy line after a trill',
    words: 'trill extension held',
    typed: 'wavy',
    picture: TRILL_LINE_PICTURE,
    isInForce: hasTrillLine,
    edit: trillLine,
  },
  {
    ...MARK,
    group: 'ornaments',
    isRare: true,
    title: 'Accidental over an ornament',
    words: 'sharp flat natural sign trill mordent turn',
    typed: 'ornament',
    ask: 'The sign over the ornament: “#”, “b”, or “n”.',
    picture: ornamentSignPicture(SIGN.sharp),
    answers: () => [
      { answer: '#', name: 'Sharp', picture: ornamentSignPicture(SIGN.sharp) },
      { answer: 'b', name: 'Flat', picture: ornamentSignPicture(SIGN.flat) },
      {
        answer: 'n',
        name: 'Natural',
        picture: ornamentSignPicture(SIGN.natural),
      },
    ],
    answered: ornamentSignTyped,
    unanswered: 'Remove the ornament’s accidental',
    edit: ornamentSign,
  },
  {
    ...MARK,
    group: 'ornaments',
    title: 'Tremolo',
    words: 'strokes through the stem same note again roll shake',
    ask: 'Strokes through the stem: 1, 2, or 3.',
    picture: tremoloPicture(3),
    answers: () =>
      STROKES.map((one) => ({
        ...one,
        picture: tremoloPicture(Number(one.answer)),
      })),
    answered: (editor) => tremoloTyped(editor, 'tremolo'),
    unanswered: 'Remove the tremolo',
    edit: tremolo,
  },
  {
    ...MARK,
    group: 'ornaments',
    isRare: true,
    title: 'Tremolo between two notes',
    words: 'strokes alternating two chords shake',
    typed: 'between',
    ask: 'Strokes from this note to the next: 1, 2, or 3.',
    picture: tremoloBetweenPicture(3),
    answers: () =>
      STROKES.map((one) => ({
        ...one,
        picture: tremoloBetweenPicture(Number(one.answer)),
      })),
    answered: (editor) => tremoloTyped(editor, 'tremoloToNext'),
    unanswered: 'Remove the tremolo between the notes',
    edit: tremoloBetween,
  },
  ...GUITAR_COMMANDS,
  {
    kind: 'fingers',
    button: 'marks',
    group: 'fingers',
    on: ['piano', 'guitar'],
    name: 'Finger',
    title: 'Finger for this note',
    words: 'fingering number hand thumb',
    typed: 'finger',
    ask: 'A finger, or a chord’s from the lowest, as “1 3 5” or “p i m a”.',
    picture: fingerPicture('1'),
    answers: fingerAnswers,
    answered: fingerTyped,
    unanswered: 'Remove the note’s fingers',
    edit: finger,
  },
  {
    ...MARK,
    group: 'fingers',
    on: 'piano',
    name: 'Circled finger',
    title: 'Circle round the finger',
    words: 'circled ringed fingering number piano',
    typed: 'circle',
    picture: CIRCLED_FINGER_PICTURE,
    isInForce: isFingerCircled,
    edit: circleFinger,
  },
  {
    ...MARK,
    group: 'words',
    title: 'Words over a note',
    words: 'text staff technique pizz arco write',
    typed: 'text',
    ask: 'Words over this note.',
    picture: wordsAtNotePicture('pizz.', 'above'),
    answers: () =>
      wordAnswers([
        ['pizz.', 'plucked'],
        ['arco', 'with the bow'],
        ['simile', 'go on in the same way'],
        ['solo', 'alone'],
        ['tutti', 'all together'],
      ]),
    answered: (editor) => wordsAt(editor, 'above'),
    unanswered: 'Remove the words at this note',
    edit: (editor, answer) => words(editor, answer, 'above'),
  },
  {
    ...MARK,
    group: 'words',
    name: 'Expression',
    title: 'Expression under a note',
    words: 'text words italics how it feels write',
    typed: 'expression',
    ask: 'Words under this note, in italics.',
    picture: wordsAtNotePicture('dolce', 'below'),
    answers: () =>
      wordAnswers([
        ['dolce', 'sweetly'],
        ['cantabile', 'as if sung'],
        ['espressivo', 'with feeling'],
        ['legato', 'smoothly joined'],
        ['leggiero', 'lightly'],
        ['cresc.', 'getting louder'],
        ['dim.', 'getting softer'],
      ]),
    answered: (editor) => wordsAt(editor, 'below'),
    unanswered: 'Remove the words at this note',
    edit: (editor, answer) => words(editor, answer, 'below'),
  },
]
