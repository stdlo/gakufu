// What is set for the score, and what the app does with the whole of it.

import { eventAt, setDynamic, setPickup, type Dynamic } from '@gakufu/core'
import { addMeasure, removeMeasures, transpose } from './changes.ts'
import {
  changeInstrument,
  changeRecorderSize,
  showRecorderSystem,
} from './partChanges.ts'
import { passCheck, stepCheck } from './checking.ts'
import { NOTE_CHANGING, type Command } from './command.ts'
import {
  apply,
  display,
  partAtSelection,
  refuse,
  type Editor,
} from './editor.ts'
import { INSTRUMENTS } from './instrument.ts'
import { atMeasure, SIGNATURE_COMMANDS } from './signatureCommands.ts'
import { chooseSound, detailOf, SOUND_CHOICES, SOUND_NAMES } from './sounds.ts'

const DYNAMICS: Dynamic[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff']
// The distances a score is transposed by, in semitones, and their names.
export const DISTANCES = new Map([
  [1, 'a semitone'],
  [2, 'a tone'],
  [3, '3 semitones'],
  [4, '4 semitones'],
  [5, '5 semitones'],
  [6, '6 semitones'],
  [12, 'an octave'],
])

function rename(editor: Editor, answer: string): Editor {
  const title = answer.trim()
  return title === ''
    ? refuse(editor, 'A score needs a title.')
    : apply(editor, (score) => ({ ...score, title }))
}

function nameComposer(editor: Editor, answer: string): Editor {
  const composer = answer.trim() || undefined
  return composer === editor.score.composer
    ? refuse(editor, 'That is how it is already.')
    : apply(editor, (score) => ({ ...score, composer }))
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

export const SCORE_COMMANDS: Command[] = [
  {
    kind: 'playing',
    button: 'top',
    id: 'play',
    in: 'any',
    title: 'Play or pause',
    words: 'listen hear sound stop',
    key: ' ',
    hint: 'plays from the selected note',
    act: (shell) => shell.togglePlayback(),
  },
  {
    kind: 'playing',
    button: 'edit',
    id: 'playIn',
    title: 'Play in from a MIDI instrument or a microphone',
    act: (shell) => shell.openPlayIn(),
  },
  {
    kind: 'fingers',
    button: 'top',
    id: 'panel',
    in: 'any',
    title: 'Fingering: show or hide',
    key: 'P',
    act: (shell) => shell.toggleSidePanel(),
  },
  {
    kind: 'app',
    button: 'top',
    id: 'palette',
    in: 'any',
    title: 'The command list: every command and its key',
    key: 'Ctrl+K',
    act: (shell) => shell.openPalette(),
  },
  {
    kind: 'app',
    button: 'top',
    id: 'options',
    in: 'any',
    title: 'Options: how the app looks',
    words: 'bigger smaller size zoom theme dark light settings',
    key: 'Ctrl+,',
    act: (shell) => shell.openOptions(),
  },
  {
    kind: 'app',
    button: 'top',
    id: 'help',
    in: 'any',
    title: 'Help: where everything is, and its key',
    name: 'Help',
    key: 'F1',
    act: (shell) => shell.openHelp(),
  },
  {
    kind: 'score',
    button: 'score',
    id: 'tablature',
    in: 'any',
    title: 'Guitar tablature under the staff: show or hide',
    said: 'tab',
    edit: toggleRow('showTab'),
  },
  {
    kind: 'score',
    button: 'score',
    id: 'fingerings',
    in: 'any',
    title: 'Recorder fingerings under the notes: show or hide',
    edit: toggleRow('showFingerings'),
  },
  {
    kind: 'score',
    button: 'score',
    id: 'noteNames',
    in: 'any',
    title: 'Note names under the notes: show or hide',
    edit: toggleRow('showNoteNames'),
  },
  {
    kind: 'measures',
    button: 'measure',
    id: 'addMeasure',
    title: 'Add a measure after this one',
    words: 'insert new',
    key: 'Ctrl+B',
    edit: (e) => addMeasure(e, 'after'),
  },
  {
    kind: 'measures',
    button: 'measure',
    title: 'Add a measure before this one',
    edit: (e) => addMeasure(e, 'before'),
  },
  {
    in: NOTE_CHANGING,
    kind: 'measures',
    button: 'measure',
    id: 'deleteMeasures',
    title: 'Delete the selected measures',
    words: 'erase remove',
    key: 'Ctrl+Backspace',
    once: true,
    edit: removeMeasures,
  },
  ...[...DISTANCES].flatMap(([semitones, distance]) =>
    [1, -1].map((direction) => ({
      kind: 'score' as const,
      button: 'transpose' as const,
      id: `transpose${direction > 0 ? '+' : '-'}${semitones}`,
      title: `Transpose ${direction > 0 ? 'up' : 'down'} ${distance}`,
      edit: (editor: Editor) => transpose(editor, semitones * direction),
    })),
  ),
  ...SIGNATURE_COMMANDS,
  ...DYNAMICS.map((dynamic) => ({
    kind: 'marks' as const,
    button: 'marks' as const,
    name: dynamic,
    title: `Dynamic: ${dynamic}`,
    words: 'dynamics volume loud louder soft softer quiet quieter',
    said: dynamic,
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
    kind: 'score',
    button: 'score',
    id: `instrument-${instrument}`,
    oneOf: 'Instrument',
    name: instrument,
    title: `Instrument: this part is for ${instrument}`,
    edit: (editor) => changeInstrument(editor, instrument),
  })),
  ...SOUND_CHOICES.map((sound): Command => ({
    kind: 'playing',
    button: 'score',
    id: `sound-${sound}`,
    in: 'any',
    oneOf: 'Sound of this part',
    name: SOUND_NAMES[sound],
    words: 'timbre voice tone soundfont',
    title: `Sound: this part is played as ${SOUND_NAMES[sound].toLowerCase()}`,
    detail: () => detailOf(sound),
    edit: (editor) => chooseSound(editor, sound),
    act: (shell) => shell.fetchSound(sound),
  })),
  ...(['soprano', 'alto'] as const).map((size): Command => ({
    kind: 'score',
    button: 'score',
    oneOf: 'Recorder',
    name: size,
    title: `Recorder: this part is for ${size === 'alto' ? 'an alto' : 'a soprano'}`,
    edit: (editor) => changeRecorderSize(editor, size),
  })),
  ...(['baroque', 'german'] as const).map((system): Command => ({
    in: 'any',
    kind: 'score',
    button: 'score',
    oneOf: 'Recorder fingering',
    title: `Recorder fingering: ${system === 'baroque' ? 'baroque (English)' : 'German'}`,
    edit: (editor) => showRecorderSystem(editor, system),
  })),
  {
    kind: 'measures',
    button: 'measure',
    name: 'Pickup measure',
    title: 'Pickup measure, as long as its notes: on or off',
    words: 'upbeat anacrusis',
    edit: atMeasure((score, measure) =>
      setPickup(score, measure, !score.measures[measure]?.pickup),
    ),
  },
  {
    kind: 'score',
    button: 'score',
    name: 'Title',
    title: 'Rename the score',
    typed: 'title',
    ask: 'Title',
    answered: ({ score }) => score.title,
    words: 'name',
    edit: rename,
  },
  {
    kind: 'score',
    button: 'score',
    name: 'Composer',
    title: 'Name the composer',
    typed: 'composer',
    ask: 'Composer (empty removes the name)',
    answered: ({ score }) => score.composer ?? '',
    words: 'author',
    unanswered: 'Remove the composer’s name',
    edit: nameComposer,
  },
  {
    id: 'print',
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Print, or export PDF',
    key: 'Ctrl+P',
    act: (shell) => shell.print(),
  },
  {
    id: 'toCheck',
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'To check: show or hide what may be wrong',
    key: '!',
    act: (shell) => shell.toggleChecks(),
  },
  {
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Next to check',
    key: 'F8',
    edit: (editor) => stepCheck(editor, 1),
    act: (shell) => shell.showSource(),
  },
  {
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Previous to check',
    key: 'Shift+F8',
    edit: (editor) => stepCheck(editor, -1),
    act: (shell) => shell.showSource(),
  },
  {
    kind: 'files',
    button: 'score',
    title: 'This one is right: go to the next to check',
    key: 'Enter',
    edit: passCheck,
  },
  {
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Original pages: show or hide',
    act: (shell) => shell.toggleSource(),
  },
  {
    kind: 'files',
    button: 'score',
    title: 'Original pages: remove them from this score',
    act: (shell) => shell.detachSource(),
  },
  {
    id: 'shareLink',
    in: 'any',
    kind: 'files',
    button: 'score',
    name: 'Share a link',
    title: 'Share a link that holds the score',
    words: 'send url',
    act: (shell) => shell.shareLink(),
  },
  {
    kind: 'files',
    button: 'score',
    id: 'saveCopy',
    in: 'any',
    title: 'Save a copy as a Gakufu file',
    key: 'Ctrl+S',
    act: (shell) => shell.saveCopy(),
  },
  {
    id: 'exportMusicXml',
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Export MusicXML',
    act: (shell) => shell.exportMusicXml(),
  },
  {
    id: 'exportMidi',
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Export MIDI',
    act: (shell) => shell.exportMidi(),
  },
  {
    in: 'any',
    kind: 'files',
    button: 'top',
    title: 'Back to the library',
    act: (shell) => shell.closeScore(),
  },
]
