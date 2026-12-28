// Every action the editor has, in one list, which is also the one table
// of its keys: the key handler, the list of a mode's keys, the key hints,
// and the README's tables are all read from it, so none of them can say a
// key the others don't.

import {
  eventAt,
  FRETTING_FINGERS,
  KEYBOARD_FINGERS,
  measureMetaAt,
  partAt,
  PLUCKING_FINGERS,
  quartersIn,
  setClef,
  setDynamic,
  setKey,
  setMeasureMeta,
  setPickup,
  setTime,
  STEPS,
  tempoBeatOf,
  type Articulation,
  type Clef,
  type DurationBase,
  type Dynamic,
  type Instrument,
  type Score,
} from '@gakufu/core'
import {
  addMeasure,
  articulate,
  changeInstrument,
  changeRecorderSize,
  copy,
  cut,
  finger,
  hold,
  pitchAlter,
  pitchOctave,
  pitchSteps,
  remove,
  removeMeasures,
  showRecorderSystem,
  slur,
  transpose,
} from './changes.ts'
import {
  apply,
  partAtSelection,
  display,
  enterChords,
  enterLyrics,
  goToMeasure,
  move,
  moveMeasure,
  moveStaff,
  redo,
  refuse,
  refuseWhileViewing,
  selectMeasure,
  setEditing,
  setVoice,
  toggleStacking,
  toggleNotes,
  toNormal,
  undo,
  MODE_WORD,
  type Editor,
  type ModeName,
} from './editor.ts'
import {
  enterFingers,
  removeFingers,
  skipFinger,
  toggleOtherSide,
  typeFinger,
  typePluck,
} from './fingers.ts'
import { INSTRUMENTS } from './instrument.ts'
import {
  enterMeasures,
  firstEnding,
  repeatMeasures,
  secondEnding,
  toggleStaves,
} from './measures.ts'
import {
  paste,
  setBase,
  tie,
  toggleDot,
  toggleTriplet,
  typeChordNote,
  typeLetter,
  typeRest,
} from './entry.ts'

// What a command can do besides change the editor.
export type Shell = {
  togglePlayback: () => void
  openPalette: () => void
  // Lists the keys of the mode the editor is in.
  openKeys: () => void
  // Opens the line a command is typed on.
  openLine: () => void
  toggleSidePanel: () => void
  openOptions: () => void
  openPlayIn: () => void
  print: () => void
  // Goes to the next or previous measure that wants a look.
  goToProblem: (direction: 1 | -1) => void
  // Passes the selected measure as read right, and goes to the next.
  passMeasure: () => void
  toggleSource: () => void
  detachSource: () => void
  exportMusicXml: () => void
  exportMidi: () => void
  saveCopy: () => void
  closeScore: () => void
}

export type Command = {
  // A name for the toolbar to find the command by.
  id?: string
  // The modes the command is offered in: every one, or its own, which it
  // names. With none, every mode but View. A mode's own command has its
  // key there before a command of every mode does, so a mode changes only
  // the keys it names.
  in?: 'any' | ModeName | ModeName[]
  // The instruments whose staff the command is for, when it is not for
  // every one: a piano's fingers are not a guitar's.
  on?: Instrument | Instrument[]
  title: string
  // The key that runs it, as `keyOf` writes keys: 'Ctrl+Shift+Z'.
  key?: string
  // A second key for it, nearer the hand than the first.
  alsoKey?: string
  // What the key hints say of it, after its key. Commands that follow
  // one another with the same words share them, as 'A to G a note'.
  hint?: string
  // What the lyric or chord box does at the key. The box has the text, so
  // `TextEntry` does it.
  box?: BoxAction
  // What is typed on the line that `:` opens to run it. A command that
  // asks has its answer typed after it.
  typed?: string
  // The question to ask before running, when the command needs a value.
  ask?: string
  edit?: (editor: Editor, answer: string) => Editor
  act?: (shell: Shell) => void
}

// What a lyric or chord box does with its text at a key: keeps it and
// goes to the next note or the one before, carries a word on with a
// hyphen, goes back from an empty box, changes verse, or keeps it and
// leaves.
export type BoxAction =
  | 'next'
  | 'previous'
  | 'hyphen'
  | 'back'
  | 'verseDown'
  | 'verseUp'
  | 'keep'

const BOXES: ModeName[] = ['lyrics', 'chords']

// The instruments whose notes take fingers.
const FINGERED: Instrument[] = ['piano', 'guitar']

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

const KEY_NAMES = [
  'C♭ major, A♭ minor',
  'G♭ major, E♭ minor',
  'D♭ major, B♭ minor',
  'A♭ major, F minor',
  'E♭ major, C minor',
  'B♭ major, G minor',
  'F major, D minor',
  'C major, A minor',
  'G major, E minor',
  'D major, B minor',
  'A major, F♯ minor',
  'E major, C♯ minor',
  'B major, G♯ minor',
  'F♯ major, D♯ minor',
  'C♯ major, A♯ minor',
]

const TIMES = [
  '2/4',
  '3/4',
  '4/4',
  '5/4',
  '6/4',
  '2/2',
  '3/8',
  '6/8',
  '9/8',
  '12/8',
]
const DYNAMICS: Dynamic[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff']
// Each clef, its name, and the word it is typed by.
const CLEFS: [Clef, string, string][] = [
  ['treble', 'treble', 'treble'],
  ['bass', 'bass', 'bass'],
  ['treble8vb', 'treble, an octave lower (guitar)', 'guitar'],
  ['treble8va', 'treble, an octave higher (soprano recorder)', 'soprano'],
]
const ARTICULATIONS: [Articulation, string][] = [
  ['staccato', 'Shift+S'],
  ['accent', 'Shift+V'],
  ['tenuto', 'Shift+N'],
  ['marcato', 'Shift+O'],
]

// Changes the score at the measure of the selection.
function atMeasure(
  change: (score: Score, measure: number, editor: Editor) => Score,
): (editor: Editor) => Editor {
  return (editor) => {
    const measure = editor.selection?.head.measure ?? editor.cursor.measure
    return apply(editor, (score) => change(score, measure, editor))
  }
}

function toggleMeta(flag: 'repeatStart' | 'repeatEnd') {
  return atMeasure((score, measure) =>
    setMeasureMeta(score, measure, {
      [flag]: !score.measures[measure]?.[flag],
    }),
  )
}

// Shows or hides a row under the first staff of the part the selection is
// in. The scores undo holds are given the same setting, whatever their own.
function toggleRow(row: 'showTab' | 'showFingerings' | 'showNoteNames') {
  return (editor: Editor): Editor => {
    const index = partAtSelection(editor)
    const isShown = editor.score.parts[index]?.[row] === true
    return display(editor, (score) => ({
      ...score,
      parts: score.parts.map((part, i) =>
        i === index ? { ...part, [row]: !isShown } : part,
      ),
    }))
  }
}

export const COMMANDS: Command[] = [
  {
    id: 'keys',
    in: 'any',
    title: 'Every key of this mode',
    key: '?',
    hint: 'every key',
    act: (shell) => shell.openKeys(),
  },
  {
    id: 'normal',
    title: 'Normal mode, keeping what was written',
    key: 'Escape',
    hint: 'back to Normal',
    edit: toNormal,
  },
  {
    id: 'edit',
    in: 'view',
    title: 'Edit the score',
    key: 'E',
    hint: 'edits',
    edit: (editor) => setEditing(editor, true),
  },
  {
    id: 'view',
    in: 'any',
    title: 'View mode, where nothing can change the score',
    key: 'V',
    edit: (editor) => setEditing(editor, false),
  },
  {
    id: 'options',
    in: 'any',
    title: 'Options: how the app looks',
    key: 'Ctrl+,',
    act: (shell) => shell.openOptions(),
  },
  {
    id: 'tablature',
    in: 'any',
    title: 'Guitar tablature under the staff: show or hide',
    key: 'Shift+T',
    edit: toggleRow('showTab'),
  },
  {
    id: 'fingerings',
    in: 'any',
    title: 'Recorder fingerings under the notes: show or hide',
    edit: toggleRow('showFingerings'),
  },
  {
    id: 'noteNames',
    in: 'any',
    title: 'Note names under the notes: show or hide',
    edit: toggleRow('showNoteNames'),
  },
  {
    id: 'notes',
    title: 'Notes mode, where letters write notes: on or off',
    key: 'N',
    alsoKey: 'I',
    hint: 'writes notes',
    edit: toggleNotes,
  },
  // In the alphabet's order, as the list and the hints read them.
  ...STEPS.toSorted().map((step): Command => ({
    id: `note-${step}`,
    in: 'notes',
    title: `Note ${step}`,
    key: step,
    hint: 'a note',
    edit: (editor: Editor) => typeLetter(editor, step),
  })),
  ...STEPS.map((step) => ({
    title: `Add ${step} to the chord`,
    key: `Shift+${step}`,
    edit: (editor: Editor) => typeChordNote(editor, step),
  })),
  {
    id: 'stacking',
    in: 'notes',
    title: 'Stacking, where notes go into one chord: on or off',
    key: 'O',
    hint: 'stacks notes into a chord',
    edit: toggleStacking,
  },
  {
    id: 'rest',
    in: 'notes',
    title: 'Rest',
    key: '0',
    hint: 'a rest',
    edit: typeRest,
  },
  ...BASES.map((base, index): Command => ({
    id: `length-${base}`,
    in: ['normal', 'notes'],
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
  {
    id: 'up',
    title: 'Up a step',
    key: 'ArrowUp',
    alsoKey: 'Shift+K',
    edit: (e) => pitchSteps(e, 1),
  },
  {
    id: 'down',
    title: 'Down a step',
    key: 'ArrowDown',
    alsoKey: 'Shift+J',
    edit: (e) => pitchSteps(e, -1),
  },
  {
    id: 'octaveUp',
    title: 'Up an octave',
    key: 'Ctrl+ArrowUp',
    edit: (e) => pitchOctave(e, 1),
  },
  {
    id: 'octaveDown',
    title: 'Down an octave',
    key: 'Ctrl+ArrowDown',
    edit: (e) => pitchOctave(e, -1),
  },
  { id: 'sharpen', title: 'Sharpen', key: '+', edit: (e) => pitchAlter(e, 1) },
  { id: 'flatten', title: 'Flatten', key: '-', edit: (e) => pitchAlter(e, -1) },
  { id: 'tie', title: 'Tie', key: 'T', edit: tie },
  { id: 'slur', title: 'Slur', key: 'S', edit: slur },
  ...ARTICULATIONS.map(([articulation, key]) => ({
    title: `${articulation[0]?.toUpperCase()}${articulation.slice(1)}: on or off`,
    key,
    edit: (editor: Editor) => articulate(editor, articulation),
  })),
  { title: 'Fermata: on or off', key: 'Shift+U', edit: hold },
  {
    title: 'Finger for this note',
    typed: 'finger',
    ask:
      'Finger: 1 to 5, or on guitar 0 to 4 or p i m a; for a chord, one ' +
      'for each note from the lowest, with spaces (empty clears)',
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
    in: 'view',
    title: 'Select this measure',
    key: 'M',
    hint: 'selects the measure',
    edit: selectMeasure,
  },
  {
    id: 'measures',
    title: 'Measures mode, where whole measures are selected',
    key: 'M',
    hint: 'measures',
    edit: enterMeasures,
  },
  {
    id: 'staves',
    in: 'measures',
    title: 'Both staves of the part, or one',
    key: 'M',
    hint: 'both staves, or one',
    edit: toggleStaves,
  },
  {
    id: 'previousMeasure',
    in: 'measures',
    title: 'Previous measure',
    key: 'ArrowLeft',
    alsoKey: 'H',
    hint: 'go from measure to measure',
    edit: (e) => moveMeasure(e, -1),
  },
  {
    id: 'nextMeasure',
    in: 'measures',
    title: 'Next measure',
    key: 'ArrowRight',
    alsoKey: 'L',
    hint: 'go from measure to measure',
    edit: (e) => moveMeasure(e, 1),
  },
  {
    in: 'measures',
    title: 'Select back to the previous measure',
    key: 'Shift+ArrowLeft',
    alsoKey: 'Shift+H',
    edit: (e) => moveMeasure(e, -1, true),
  },
  {
    in: 'measures',
    title: 'Select on to the next measure',
    key: 'Shift+ArrowRight',
    alsoKey: 'Shift+L',
    edit: (e) => moveMeasure(e, 1, true),
  },
  {
    in: 'measures',
    title: 'Repeat signs around the selected measures: on or off',
    key: 'R',
    hint: 'repeat signs',
    edit: repeatMeasures,
  },
  {
    in: 'measures',
    title:
      'First ending on the selected measures, with its repeat sign and ' +
      'a second ending after it: on or off',
    key: '1',
    hint: 'a first ending',
    edit: firstEnding,
  },
  {
    in: 'measures',
    title: 'Second ending on the selected measures: on or off',
    key: '2',
    hint: 'a second ending',
    edit: secondEnding,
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
    title: 'First measure',
    key: '^',
    hint: 'go to the first and the last measure',
    edit: (e) => goToMeasure(e, 0),
  },
  {
    in: 'any',
    title: 'Last measure',
    key: '$',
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
  { id: 'delete', title: 'Delete', key: 'Backspace', edit: remove },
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
    key: 'Ctrl+Shift+Z',
    alsoKey: 'Y',
    hint: 'redoes',
    edit: redo,
  },
  { in: 'any', title: 'Copy', key: 'Ctrl+C', edit: copy },
  { title: 'Cut', key: 'Ctrl+X', edit: cut },
  { title: 'Paste', key: 'Ctrl+V', edit: paste },
  {
    id: 'play',
    in: 'any',
    title: 'Play or pause',
    key: ' ',
    hint: 'plays from the selected note',
    act: (shell) => shell.togglePlayback(),
  },
  {
    id: 'playIn',
    title: 'Play in from a MIDI instrument or a microphone',
    act: (shell) => shell.openPlayIn(),
  },
  {
    id: 'fingers',
    title: 'Fingers mode, where a key fingers a note and goes on',
    key: '#',
    hint: 'fingers',
    edit: enterFingers,
  },
  ...KEYBOARD_FINGERS.map((finger): Command => ({
    id: `finger-${finger}`,
    in: 'fingers',
    on: 'piano',
    title: `Finger ${finger}`,
    key: String(finger),
    hint: 'a finger',
    edit: (editor) => typeFinger(editor, finger),
  })),
  {
    id: 'otherSide',
    in: 'fingers',
    on: 'piano',
    title: 'The next number on the other side of the staff: on or off',
    key: '~',
    hint: 'the other side',
    edit: toggleOtherSide,
  },
  ...FRETTING_FINGERS.map((finger): Command => ({
    id: `fret-${finger}`,
    in: 'fingers',
    on: 'guitar',
    title: finger === 0 ? 'Open string' : `Fretting finger ${finger}`,
    key: String(finger),
    hint: 'a fretting finger',
    edit: (editor) => typeFinger(editor, finger),
  })),
  ...PLUCKING_FINGERS.map((pluck): Command => ({
    id: `pluck-${pluck}`,
    in: 'fingers',
    on: 'guitar',
    title: `Plucking finger ${pluck}`,
    key: pluck.toUpperCase(),
    hint: 'a plucking finger',
    edit: (editor) => typePluck(editor, pluck),
  })),
  {
    id: 'noFinger',
    in: 'fingers',
    on: FINGERED,
    title: 'No finger for this note',
    key: '-',
    hint: 'none',
    edit: skipFinger,
  },
  {
    id: 'removeFingers',
    in: 'fingers',
    on: FINGERED,
    title: "Take the note's fingers off",
    key: 'Backspace',
    hint: 'takes them off',
    edit: removeFingers,
  },
  {
    id: 'line',
    title: 'Type a line: a key, a time, a clef, or a tempo',
    key: ':',
    hint: 'a typed line',
    act: (shell) => shell.openLine(),
  },
  {
    id: 'lyrics',
    title: 'Lyrics mode, for the words under the notes',
    key: 'W',
    hint: 'lyrics',
    edit: enterLyrics,
  },
  {
    id: 'chords',
    title: 'Chords mode, for a chord symbol over the note',
    key: 'Q',
    hint: 'chord symbols',
    edit: enterChords,
  },
  {
    in: 'lyrics',
    title: 'Keep the word and go to the next note',
    key: ' ',
    alsoKey: 'Tab',
    hint: 'the next note',
    box: 'next',
  },
  {
    in: 'lyrics',
    title: 'Carry the word on to the next note with a hyphen',
    key: '-',
    hint: 'carries the word on',
    box: 'hyphen',
  },
  {
    in: 'lyrics',
    title: 'Next verse',
    key: 'ArrowDown',
    hint: 'the next verse',
    box: 'verseDown',
  },
  { in: 'lyrics', title: 'Previous verse', key: 'ArrowUp', box: 'verseUp' },
  {
    in: 'chords',
    title: 'Keep the symbol and go to the next note',
    key: 'Tab',
    hint: 'the next note',
    box: 'next',
  },
  {
    in: 'chords',
    title: 'From an empty box, go to the next note',
    key: ' ',
    box: 'next',
  },
  {
    in: BOXES,
    title: 'Keep the text and go to the note before',
    key: 'Shift+Tab',
    box: 'previous',
  },
  {
    in: BOXES,
    title: 'In an empty box, go back to the note before',
    key: 'Backspace',
    box: 'back',
  },
  {
    in: BOXES,
    title: 'Keep the text and go back to Normal',
    key: 'Escape',
    alsoKey: 'Enter',
    hint: 'keeps it, back to Normal',
    box: 'keep',
    edit: toNormal,
  },
  {
    id: 'panel',
    in: 'any',
    title: 'Fingering and chords: show or hide',
    key: 'P',
    act: (shell) => shell.toggleSidePanel(),
  },
  {
    id: 'palette',
    in: 'any',
    title: 'Every command and its key',
    key: 'Ctrl+K',
    act: (shell) => shell.openPalette(),
  },
  {
    id: 'addMeasure',
    title: 'Add a measure after this one',
    key: 'Ctrl+B',
    edit: (e) => addMeasure(e, 'after'),
  },
  {
    title: 'Add a measure before this one',
    edit: (e) => addMeasure(e, 'before'),
  },
  {
    title: 'Delete the selected measures',
    key: 'Ctrl+Backspace',
    edit: removeMeasures,
  },
  ...[1, 2, 3, 4, 5, 6, 12].flatMap((semitones) =>
    [1, -1].map((direction) => ({
      id: `transpose${direction > 0 ? '+' : '-'}${semitones}`,
      title:
        semitones === 12
          ? `Transpose ${direction > 0 ? 'up' : 'down'} an octave`
          : `Transpose ${direction > 0 ? 'up' : 'down'} ${semitones} ` +
            `semitone${semitones > 1 ? 's' : ''}`,
      edit: (editor: Editor) => transpose(editor, semitones * direction),
    })),
  ),
  ...KEY_NAMES.map((name, index) => ({
    title: `Key from here: ${name}`,
    // By its major key, with the letters a keyboard has for the signs.
    typed: `key ${name.split(' ')[0]?.replace('♭', 'b').replace('♯', '#')}`,
    edit: atMeasure((score, measure) =>
      setKey(score, measure, {
        fifths: index - 7,
        mode: score.measures[measure]?.key.mode ?? 'major',
      }),
    ),
  })),
  ...TIMES.map((time) => ({
    title: `Time from here: ${time}`,
    typed: `time ${time}`,
    edit: atMeasure((score, measure) => {
      const [beats, beatType] = time.split('/').map(Number)
      return beats && beatType
        ? setTime(score, measure, { beats, beatType })
        : score
    }),
  })),
  ...CLEFS.map(([clef, name, typed]) => ({
    title: `Clef from here: ${name}`,
    typed: `clef ${typed}`,
    edit: atMeasure((score, measure, editor) => {
      const head = editor.selection?.head ?? editor.cursor
      return setClef(
        score,
        { part: head.part, staff: head.staff, measure },
        clef,
      )
    }),
  })),
  {
    title: 'Tempo here',
    typed: 'tempo',
    ask: 'Beats a minute (empty removes the tempo)',
    edit: (editor, answer) =>
      atMeasure((score, measure) => {
        const beats = Number(answer)
        const beat = tempoBeatOf(measureMetaAt(score, measure))
        return setMeasureMeta(score, measure, {
          tempo: beats > 0 ? beats * quartersIn(beat) : undefined,
        })
      })(editor),
  },
  ...DYNAMICS.map((dynamic) => ({
    title: `Dynamic: ${dynamic}`,
    edit: (editor: Editor) => {
      const head = editor.selection?.head
      if (!head) return editor
      const has = eventAt(editor.score, head).dynamic === dynamic
      return apply(editor, (score) =>
        setDynamic(score, head, has ? undefined : dynamic),
      )
    },
  })),
  ...INSTRUMENTS.map((instrument): Command => ({
    title: `Instrument: this part is for ${instrument}`,
    edit: (editor) => changeInstrument(editor, instrument),
  })),
  ...(['soprano', 'alto'] as const).map((size): Command => ({
    title: `Recorder: this part is for ${size === 'alto' ? 'an alto' : 'a soprano'}`,
    edit: (editor) => changeRecorderSize(editor, size),
  })),
  ...(['baroque', 'german'] as const).map((system): Command => ({
    in: 'any',
    title: `Recorder fingering: ${system === 'baroque' ? 'baroque (English)' : 'German'}`,
    edit: (editor) => showRecorderSystem(editor, system),
  })),
  { title: 'Repeat starts here: on or off', edit: toggleMeta('repeatStart') },
  { title: 'Repeat ends here: on or off', edit: toggleMeta('repeatEnd') },
  {
    title: 'Pickup measure, as long as its notes: on or off',
    edit: atMeasure((score, measure) =>
      setPickup(score, measure, !score.measures[measure]?.pickup),
    ),
  },
  ...[1, 2].map((pass) => ({
    title: `Ending ${pass} on this measure: on or off`,
    edit: atMeasure((score, measure) => {
      const has = score.measures[measure]?.ending?.includes(pass)
      return setMeasureMeta(score, measure, {
        ending: has ? undefined : [pass],
      })
    }),
  })),
  {
    title: 'Rename the score',
    typed: 'title',
    ask: 'Title',
    edit: (editor, answer) =>
      answer.trim()
        ? apply(editor, (score) => ({ ...score, title: answer.trim() }))
        : editor,
  },
  {
    in: 'any',
    title: 'Print, or save as PDF',
    key: 'Ctrl+P',
    act: (shell) => shell.print(),
  },
  {
    in: 'any',
    title: 'Next problem',
    key: 'F8',
    act: (shell) => shell.goToProblem(1),
  },
  {
    in: 'any',
    title: 'Previous problem',
    key: 'Shift+F8',
    act: (shell) => shell.goToProblem(-1),
  },
  {
    title: 'This measure is right: go to the next problem',
    key: 'Enter',
    act: (shell) => shell.passMeasure(),
  },
  {
    in: 'any',
    title: 'Original pages: show or hide',
    act: (shell) => shell.toggleSource(),
  },
  {
    title: 'Original pages: remove them from this score',
    act: (shell) => shell.detachSource(),
  },
  {
    id: 'saveCopy',
    in: 'any',
    title: 'Save a copy as a Gakufu file',
    key: 'Ctrl+S',
    act: (shell) => shell.saveCopy(),
  },
  {
    in: 'any',
    title: 'Export MusicXML',
    act: (shell) => shell.exportMusicXml(),
  },
  {
    in: 'any',
    title: 'Export MIDI',
    act: (shell) => shell.exportMidi(),
  },
  {
    in: 'any',
    title: 'Back to the library',
    act: (shell) => shell.closeScore(),
  },
]

// A command's keys, the first before the one nearer the hand.
export function keysOf(command: Command): string[] {
  return [command.key, command.alsoKey].filter((key) => key !== undefined)
}

// A key as it is shown: Space by its name.
export function keyName(key: string): string {
  return key === ' ' ? 'Space' : key
}

// A command's keys as a hint shows them: 'ArrowLeft or H', or nothing.
export function keysText(command: Command): string | undefined {
  const keys = keysOf(command).map(keyName)
  return keys.length > 0 ? keys.join(' or ') : undefined
}

// A key press as commands name it: 'Ctrl+Shift+Z', 'ArrowUp', 'G'. The
// Command key on a Mac counts as Ctrl.
export function keyOf(event: KeyPress): string {
  // AltGr types a character of its own, and some browsers report it as
  // Ctrl and Alt held together.
  const isAltGraph = event.getModifierState('AltGraph')
  const ctrl = (event.ctrlKey || event.metaKey) && !isAltGraph
  // With Ctrl and Alt held, a Mac types another character for a digit,
  // so the digit is read from the key's place on the keyboard.
  const digit =
    ctrl && event.altKey ? /^Digit(\d)$/.exec(event.code)?.[1] : undefined
  const typed = event.key.length === 1 ? event.key.toUpperCase() : event.key
  const key = digit ?? typed
  // A sign that some keyboards reach only with Alt or Shift, such as '['
  // or '+', says so itself.
  const isSign = key.length === 1 && !/[A-Z0-9 ]/.test(key)
  const alt = event.altKey && !isAltGraph && !isSign
  const shift = event.shiftKey && (key.length > 1 || /[A-Z]/.test(key))
  return (
    (ctrl ? 'Ctrl+' : '') +
    (alt ? 'Alt+' : '') +
    (shift ? 'Shift+' : '') +
    (key === 'Delete' ? 'Backspace' : key)
  )
}

// What of a key press says which key it was.
export type KeyPress = Pick<
  KeyboardEvent,
  | 'key'
  | 'code'
  | 'altKey'
  | 'ctrlKey'
  | 'metaKey'
  | 'shiftKey'
  | 'getModifierState'
>

// Where a key is pressed, as far as it decides what the key does: the
// mode, and the instrument of the part the selection is in.
export type Where = { mode: ModeName; instrument: Instrument }

export function whereOf(editor: Editor): Where {
  const { instrument } = partAt(editor.score, partAtSelection(editor))
  return { mode: editor.mode.name, instrument }
}

// Whether a command is a mode's own, and not one of every mode.
export function isOwn(command: Command): boolean {
  return command.in !== undefined && command.in !== 'any'
}

// Where a command is offered, in words: 'in Notes', 'while editing'.
export function offeredWhen(command: Command): string | undefined {
  if (command.in === 'any') return undefined
  if (command.in === undefined) return 'while editing'
  const modes = [command.in].flat().map((mode) => MODE_WORD[mode])
  const staff = command.on
    ? ` on a ${[command.on].flat().join(' or ')} staff`
    : ''
  return `in ${modes.join(' or ')}${staff}`
}

// The editor saying why a command its mode doesn't offer did nothing.
export function refuseUnoffered(command: Command, editor: Editor): Editor {
  const mode = editor.mode.name
  return mode === 'view'
    ? refuseWhileViewing(editor)
    : refuse(
        editor,
        `Not in ${MODE_WORD[mode]}: “${command.title}” works ` +
          `${offeredWhen(command)}.`,
      )
}

// Whether a command is offered where the editor is.
export function isOffered(command: Command, where: Where): boolean {
  if (command.on && ![command.on].flat().includes(where.instrument)) {
    return false
  }
  if (command.in === 'any') return true
  if (command.in === undefined) return where.mode !== 'view'
  return [command.in].flat().includes(where.mode)
}

// The command a key runs where the editor is, if it runs one. A lyric or
// chord box has the keyboard for its text, so only its own keys are
// commands there.
export function commandOn(key: string, where: Where): Command | undefined {
  const offered = COMMANDS.filter(
    (command) => keysOf(command).includes(key) && isOffered(command, where),
  )
  const own = offered.find(isOwn)
  return BOXES.includes(where.mode) ? own : (own ?? offered[0])
}

// The command a key press runs where the editor is, if it runs one.
export function commandFor(event: KeyPress, where: Where): Command | undefined {
  return commandOn(keyOf(event), where)
}

// The command the toolbar knows by a name.
export function commandById(id: string): Command {
  const command = COMMANDS.find((candidate) => candidate.id === id)
  if (!command) throw new Error(`No command is named ${id}`)
  return command
}
