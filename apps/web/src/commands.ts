// Every action the editor has, in one list: the keyboard and the command
// palette both run commands from here, so each thing is done one way.

import {
  eventAt,
  measureMetaAt,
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
  move,
  moveMeasure,
  moveStaff,
  redo,
  refuse,
  refuseWhileViewing,
  selectMeasure,
  setEditing,
  setVoice,
  toggleChordEntry,
  toggleEntry,
  undo,
  type Editor,
} from './editor.ts'
import { INSTRUMENTS } from './instrument.ts'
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
  editLyrics: () => void
  editChordSymbol: () => void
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
  // Where the command is offered: while viewing only, in note entry
  // only, or everywhere. With none, wherever the score can be edited.
  in?: 'view' | 'entry' | 'any'
  title: string
  // The key that runs it, as `keyOf` writes keys: 'Ctrl+Shift+Z'.
  key?: string
  // A second key for it, nearer the hand than the first.
  alsoKey?: string
  // The question to ask before running, when the command needs a value.
  ask?: string
  edit?: (editor: Editor, answer: string) => Editor
  act?: (shell: Shell) => void
}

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
const CLEFS: [Clef, string][] = [
  ['treble', 'treble'],
  ['bass', 'bass'],
  ['treble8vb', 'treble, an octave lower (guitar)'],
  ['treble8va', 'treble, an octave higher (soprano recorder)'],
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
    id: 'edit',
    in: 'view',
    title: 'Edit the score',
    key: 'E',
    edit: (editor) => setEditing(editor, true),
  },
  {
    id: 'view',
    in: 'any',
    title: 'View only, so nothing can change the score',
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
    id: 'entry',
    title: 'Note entry: on or off',
    key: 'N',
    alsoKey: 'I',
    edit: toggleEntry,
  },
  ...STEPS.map((step): Command => ({
    id: `note-${step}`,
    in: 'entry',
    title: `Note ${step}`,
    key: step,
    edit: (editor: Editor) => typeLetter(editor, step),
  })),
  ...STEPS.map((step) => ({
    title: `Add ${step} to the chord`,
    key: `Shift+${step}`,
    edit: (editor: Editor) => typeChordNote(editor, step),
  })),
  {
    id: 'chordEntry',
    title: 'Chord entry, where notes stack into one chord: on or off',
    key: 'O',
    edit: toggleChordEntry,
  },
  { id: 'rest', in: 'entry', title: 'Rest', key: '0', edit: typeRest },
  ...BASES.map((base, index) => ({
    id: `length-${base}`,
    title: `Length: ${base} note`,
    key: String(index + 1),
    edit: (editor: Editor) => setBase(editor, base),
  })),
  { id: 'dot', title: 'Dot: on or off', key: '.', edit: toggleDot },
  {
    id: 'triplet',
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
  { title: 'Fermata: on or off', edit: hold },
  {
    title: 'Finger for this note',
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
    edit: (e) => move(e, 'left'),
  },
  {
    id: 'next',
    in: 'any',
    title: 'Next note',
    key: 'ArrowRight',
    alsoKey: 'L',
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
    title: 'Select this measure',
    key: 'M',
    edit: selectMeasure,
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
    title: 'Staff above',
    key: 'Alt+ArrowUp',
    alsoKey: 'K',
    edit: (e) => moveStaff(e, -1),
  },
  {
    in: 'any',
    title: 'Staff below',
    key: 'Alt+ArrowDown',
    alsoKey: 'J',
    edit: (e) => moveStaff(e, 1),
  },
  { id: 'delete', title: 'Delete', key: 'Backspace', edit: remove },
  { id: 'undo', title: 'Undo', key: 'Ctrl+Z', alsoKey: 'U', edit: undo },
  { id: 'redo', title: 'Redo', key: 'Ctrl+Shift+Z', edit: redo },
  { in: 'any', title: 'Copy', key: 'Ctrl+C', edit: copy },
  { title: 'Cut', key: 'Ctrl+X', edit: cut },
  { title: 'Paste', key: 'Ctrl+V', edit: paste },
  {
    id: 'play',
    in: 'any',
    title: 'Play or pause',
    key: ' ',
    act: (shell) => shell.togglePlayback(),
  },
  {
    id: 'playIn',
    title: 'Play in from a MIDI instrument or a microphone',
    act: (shell) => shell.openPlayIn(),
  },
  {
    id: 'lyrics',
    title: 'Lyrics, the words under the notes',
    key: 'W',
    act: (shell) => shell.editLyrics(),
  },
  {
    id: 'chord',
    title: 'Chord symbol',
    key: 'Q',
    act: (shell) => shell.editChordSymbol(),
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
    alsoKey: '?',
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
    edit: atMeasure((score, measure) =>
      setKey(score, measure, {
        fifths: index - 7,
        mode: score.measures[measure]?.key.mode ?? 'major',
      }),
    ),
  })),
  ...TIMES.map((time) => ({
    title: `Time from here: ${time}`,
    edit: atMeasure((score, measure) => {
      const [beats, beatType] = time.split('/').map(Number)
      return beats && beatType
        ? setTime(score, measure, { beats, beatType })
        : score
    }),
  })),
  ...CLEFS.map(([clef, name]) => ({
    title: `Clef from here: ${name}`,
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

// A command's keys as a hint shows them: 'ArrowLeft or H', or nothing.
export function keysText(command: Command): string | undefined {
  const keys = [command.key, command.alsoKey].flatMap((key) =>
    key === undefined ? [] : [key === ' ' ? 'Space' : key],
  )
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

// The editor saying why a command its mode doesn't offer did nothing.
export function refuseUnoffered(command: Command, editor: Editor): Editor {
  return command.in === 'entry' && editor.mode !== 'view'
    ? refuse(editor, 'Press Write notes, or N, first.')
    : refuseWhileViewing(editor)
}

// Whether a command is offered in a mode of the editor.
export function isOffered(command: Command, mode: Editor['mode']): boolean {
  if (command.in === 'any') return true
  if (command.in === 'view') return mode === 'view'
  if (command.in === 'entry') return mode === 'entry'
  return mode !== 'view'
}

// The command a key press runs in a mode, if it runs one.
export function commandFor(
  event: KeyPress,
  mode: Editor['mode'],
): Command | undefined {
  const key = keyOf(event)
  return COMMANDS.find(
    (command) =>
      (command.key === key || command.alsoKey === key) &&
      isOffered(command, mode),
  )
}

// The command the toolbar knows by a name.
export function commandById(id: string): Command {
  const command = COMMANDS.find((candidate) => candidate.id === id)
  if (!command) throw new Error(`No command is named ${id}`)
  return command
}
