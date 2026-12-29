// Changing the notes that are written, and moving among them.

import { STEPS, type Articulation, type DurationBase } from '@gakufu/core'
import {
  articulate,
  finger,
  hold,
  pitchAlter,
  pitchOctave,
  pitchSteps,
  remove,
  slur,
} from './changes.ts'
import { copy, cut, paste } from './clipboard.ts'
import { halve, holdThrough, oneVoice } from './restChanges.ts'
import { NOTE_CHANGING, type Command } from './command.ts'
import {
  goToMeasure,
  move,
  moveMeasure,
  moveStaff,
  setVoice,
} from './selection.ts'
import { redo, undo, type Editor, type ModeName } from './editor.ts'
import { selectAll } from './measures.ts'
import { setBase, toggleDot, toggleTriplet } from './lengths.ts'
import { tie, typeChordNote } from './entry.ts'

// The number keys, shortest note first, as notation programs have them.
const BASES: DurationBase[] = [
  '64th',
  '32nd',
  '16th',
  'eighth',
  'quarter',
  'half',
  'whole',
]

const ARTICULATIONS: [Articulation, string][] = [
  ['staccato', 'Shift+S'],
  ['accent', 'Shift+V'],
  ['tenuto', 'Shift+N'],
  ['marcato', 'Shift+O'],
]

// What is done to every selected note, a run of them in Normal or whole
// measures in Measures.
const OVER_SELECTION: ModeName[] = ['normal', 'measures']

export const NOTE_COMMANDS: Command[] = [
  ...BASES.map((base, index): Command => ({
    id: `length-${base}`,
    // In Measures 1 and 2 are the endings, so the two shortest are not
    // offered there.
    in: index < 2 ? ['normal', 'notes'] : NOTE_CHANGING,
    title: `Length: ${base} note`,
    key: String(index + 1),
    hint: 'the length',
    edit: (editor: Editor) => setBase(editor, base),
  })),
  {
    id: 'dot',
    in: ['normal', 'notes'],
    title: 'Dot: on or off',
    key: '.',
    edit: toggleDot,
  },
  {
    id: 'triplet',
    in: ['normal', 'notes'],
    title: 'Triplet: on or off',
    key: 'Ctrl+3',
    edit: toggleTriplet,
  },
  ...STEPS.map((step): Command => ({
    in: ['normal', 'notes'],
    title: `Add ${step} to the chord`,
    key: `Shift+${step}`,
    edit: (editor: Editor) => typeChordNote(editor, step),
  })),
  {
    id: 'up',
    in: NOTE_CHANGING,
    title: 'Up a step',
    key: 'ArrowUp',
    alsoKey: 'Shift+K',
    edit: (e) => pitchSteps(e, 1),
  },
  {
    id: 'down',
    in: NOTE_CHANGING,
    title: 'Down a step',
    key: 'ArrowDown',
    alsoKey: 'Shift+J',
    edit: (e) => pitchSteps(e, -1),
  },
  {
    id: 'octaveUp',
    in: NOTE_CHANGING,
    title: 'Up an octave',
    key: 'Ctrl+ArrowUp',
    edit: (e) => pitchOctave(e, 1),
  },
  {
    id: 'octaveDown',
    in: NOTE_CHANGING,
    title: 'Down an octave',
    key: 'Ctrl+ArrowDown',
    edit: (e) => pitchOctave(e, -1),
  },
  {
    id: 'sharpen',
    in: NOTE_CHANGING,
    title: 'Sharpen',
    key: '+',
    edit: (e) => pitchAlter(e, 1),
  },
  {
    id: 'flatten',
    in: NOTE_CHANGING,
    title: 'Flatten',
    key: '-',
    edit: (e) => pitchAlter(e, -1),
  },
  {
    id: 'tie',
    in: ['normal', 'notes', 'fingers'],
    title: 'Tie',
    key: 'T',
    edit: tie,
  },
  {
    id: 'holdThrough',
    in: OVER_SELECTION,
    title: 'Hold notes through the rests after them',
    key: 'Shift+R',
    edit: holdThrough,
  },
  {
    id: 'halve',
    in: OVER_SELECTION,
    title: 'Halve notes, with a rest after each',
    key: 'Shift+X',
    edit: halve,
  },
  {
    id: 'oneVoice',
    in: OVER_SELECTION,
    title: 'Make this staff one voice',
    key: 'Shift+M',
    edit: oneVoice,
  },
  { id: 'slur', title: 'Slur', key: 'S', edit: slur },
  ...ARTICULATIONS.map(([articulation, key]) => ({
    title: `${articulation[0]?.toUpperCase()}${articulation.slice(1)}: on or off`,
    key,
    edit: (editor: Editor) => articulate(editor, articulation),
  })),
  { title: 'Fermata: on or off', key: 'Shift+Y', edit: hold },
  {
    title: 'Finger for this note',
    typed: 'finger',
    ask:
      'Finger: 1 to 5, or on guitar 0 to 4 or p i m a; for a chord, one ' +
      'for each note from the lowest, with spaces (empty removes them)',
    unanswered: 'Remove the note’s fingers',
    edit: finger,
  },
  {
    id: 'previous',
    in: 'any',
    title: 'Previous note',
    key: 'ArrowLeft',
    alsoKey: 'H',
    hint: 'go from note to note',
    edit: (e) => move(e, 'left'),
  },
  {
    id: 'next',
    in: 'any',
    title: 'Next note',
    key: 'ArrowRight',
    alsoKey: 'L',
    hint: 'go from note to note',
    edit: (e) => move(e, 'right'),
  },
  {
    in: 'any',
    title: 'Select back to the previous note',
    key: 'Shift+ArrowLeft',
    alsoKey: 'Shift+H',
    edit: (e) => move(e, 'left', true),
  },
  {
    in: 'any',
    title: 'Select on to the next note',
    key: 'Shift+ArrowRight',
    alsoKey: 'Shift+L',
    edit: (e) => move(e, 'right', true),
  },
  {
    in: 'any',
    title: 'Previous measure',
    key: 'Ctrl+ArrowLeft',
    alsoKey: '[',
    edit: (e) => moveMeasure(e, -1),
  },
  {
    in: 'any',
    title: 'Next measure',
    key: 'Ctrl+ArrowRight',
    alsoKey: ']',
    edit: (e) => moveMeasure(e, 1),
  },
  {
    in: 'any',
    title: 'Select back to the previous measure',
    key: '{',
    edit: (e) => moveMeasure(e, -1, true),
  },
  {
    in: 'any',
    title: 'Select on to the next measure',
    key: '}',
    edit: (e) => moveMeasure(e, 1, true),
  },
  {
    in: 'any',
    title: 'Select back to the first measure',
    key: 'Shift+Home',
    edit: (e) => goToMeasure(e, 0, true),
  },
  {
    in: 'any',
    title: 'Select on to the last measure',
    key: 'Shift+End',
    edit: (e) => goToMeasure(e, e.score.measures.length - 1, true),
  },
  {
    id: 'selectAll',
    title: 'Select every measure, on every staff of this part',
    key: 'Ctrl+A',
    edit: selectAll,
  },
  {
    in: 'any',
    title: 'First measure',
    key: '^',
    // On some keyboards ^ waits for a letter to stand on.
    alsoKey: 'Home',
    hint: 'go to the first and the last measure',
    edit: (e) => goToMeasure(e, 0),
  },
  {
    in: 'any',
    title: 'Last measure',
    key: '$',
    alsoKey: 'End',
    hint: 'go to the first and the last measure',
    edit: (e) => goToMeasure(e, e.score.measures.length - 1),
  },
  {
    id: 'voice1',
    in: 'any',
    title: 'Voice 1',
    key: 'Ctrl+Alt+1',
    edit: (e) => setVoice(e, 0),
  },
  {
    id: 'voice2',
    in: 'any',
    title: 'Voice 2',
    key: 'Ctrl+Alt+2',
    edit: (e) => setVoice(e, 1),
  },
  {
    in: 'any',
    title: 'Staff below',
    key: 'Alt+ArrowDown',
    alsoKey: 'J',
    hint: 'change staff',
    edit: (e) => moveStaff(e, 1),
  },
  {
    in: 'any',
    title: 'Staff above',
    key: 'Alt+ArrowUp',
    alsoKey: 'K',
    hint: 'change staff',
    edit: (e) => moveStaff(e, -1),
  },
  {
    id: 'delete',
    in: NOTE_CHANGING,
    title: 'Delete',
    key: 'Backspace',
    once: true,
    edit: remove,
  },
  {
    id: 'undo',
    title: 'Undo',
    key: 'Ctrl+Z',
    alsoKey: 'U',
    hint: 'undoes',
    edit: undo,
  },
  {
    id: 'redo',
    title: 'Redo',
    key: 'Shift+U',
    alsoKey: 'Ctrl+Shift+Z',
    hint: 'redoes',
    edit: redo,
  },
  { in: 'any', title: 'Copy', key: 'Ctrl+C', edit: copy },
  { in: NOTE_CHANGING, title: 'Cut', key: 'Ctrl+X', once: true, edit: cut },
  { in: NOTE_CHANGING, title: 'Paste', key: 'Ctrl+V', edit: paste },
]
