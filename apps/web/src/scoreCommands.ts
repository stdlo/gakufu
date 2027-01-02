// What is set for the score, and what the app does with the whole of it.

import { partAt, setPickup, type Part } from '@gakufu/core'
import { addMeasure, removeMeasures, transpose } from './changes.ts'
import {
  changeRecorderSize,
  changeStaffCount,
  chooseSound,
  showRecorderSystem,
} from './partChanges.ts'
import { passIssue, stepIssue } from './issueActions.ts'
import { setEditing } from './modes.ts'
import { NOTE_CHANGING, type Command } from './command.ts'
import {
  apply,
  display,
  partAtSelection,
  refuse,
  selectedSpan,
  type Editor,
} from './editor.ts'
import { INSTRUMENTS } from './instrument.ts'
import { LINE_COMMANDS } from './lineCommands.ts'
import { tooLongFor } from './names.ts'
import { PAGE_TEXT_COMMANDS } from './pageTextCommands.ts'
import {
  addedMeasurePicture,
  boxedPicture,
  DELETED_MEASURE_PICTURE,
  PICKUP_PICTURE,
  PLAY_IN_PICTURE,
} from './pictures.ts'
import { atMeasure, SIGNATURE_COMMANDS } from './signatureCommands.ts'
import { rehearsal, rehearsalAnswers, rehearsalAt } from './wordChanges.ts'
import { detailOf, SOUND_CHOICES, SOUND_NAMES } from './sounds.ts'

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
  if (title === '') return refuse(editor, 'A score needs a title.')
  const tooLong = tooLongFor('title', title)
  return tooLong
    ? refuse(editor, tooLong)
    : apply(editor, (score) => ({ ...score, title }))
}

function nameComposer(editor: Editor, answer: string): Editor {
  const composer = answer.trim() || undefined
  if (composer === editor.score.composer) {
    return refuse(editor, 'That is how it is already.')
  }
  const tooLong = tooLongFor('composer', composer ?? '')
  return tooLong
    ? refuse(editor, tooLong)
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

// The part the selection is in.
function partHere(editor: Editor): Part {
  return partAt(editor.score, partAtSelection(editor))
}

export const SCORE_COMMANDS: Command[] = [
  {
    kind: 'playing',
    button: 'top',
    id: 'play',
    touch: 'bar',
    in: 'any',
    title: 'Play or pause',
    words: 'listen hear sound stop',
    key: ' ',
    hint: 'plays',
    act: (shell) => shell.togglePlayback(),
  },
  {
    kind: 'playing',
    via: 'play',
    id: 'playFrom',
    keyboard: ['notes', 'fingers', 'lyrics', 'chords'],
    touch: 'bar',
    in: 'any',
    title: 'Play from the selected note',
    byTouch: 'From here',
    words: 'listen hear start again',
    act: (shell) => shell.playFromHere(),
  },
  {
    kind: 'playing',
    button: 'top',
    id: 'repeat',
    touch: 'first',
    in: 'any',
    title: 'Repeat',
    words: 'loop practise practice passage round again over selected',
    key: '%',
    once: true,
    hint: 'repeats',
    act: (shell) => shell.toggleRepeating(),
  },
  {
    kind: 'playing',
    button: 'more',
    group: 'more',
    picture: PLAY_IN_PICTURE,
    id: 'playIn',
    touch: 'whole',
    title: 'Play in',
    words: 'from a midi instrument microphone record',
    act: (shell) => shell.openPlayIn(),
  },
  {
    kind: 'fingers',
    button: 'top',
    id: 'panel',
    touch: 'bar',
    in: 'any',
    title: 'Fingering',
    words: 'panel show hide',
    key: 'P',
    act: (shell) => shell.toggleSidePanel(),
  },
  {
    kind: 'fingers',
    via: 'panel',
    in: 'any',
    title: 'Look up a chord',
    words: 'name shape how to play find dictionary transpose',
    typed: 'chord',
    act: (shell) => shell.openLookUp(),
  },
  {
    kind: 'app',
    button: 'top',
    id: 'find',
    touch: 'options',
    in: 'any',
    title: 'Find',
    formerly: ['Command list', 'Type a line'],
    words: 'commands every key search typed palette',
    key: ':',
    alsoKey: 'Ctrl+K',
    appKey: 'Ctrl+F',
    act: (shell) => shell.openFind(),
  },
  {
    kind: 'app',
    button: 'top',
    id: 'options',
    touch: 'bar',
    in: 'any',
    title: 'Options',
    words:
      'bigger smaller size zoom theme dark light settings how the app looks',
    appKey: 'Ctrl+,',
    act: (shell) => shell.openOptions(),
  },
  {
    kind: 'app',
    button: 'top',
    id: 'help',
    touch: 'options',
    in: 'any',
    title: 'Help',
    words: 'how what keys manual',
    key: '?',
    alsoKey: 'F1',
    act: (shell) => shell.openHelp(),
  },
  {
    kind: 'score',
    button: 'score',
    id: 'tablature',
    in: 'any',
    title: 'Guitar tablature',
    words: 'tab under the staff show hide',
    typed: 'tab',
    edit: toggleRow('showTab'),
  },
  {
    kind: 'score',
    button: 'score',
    id: 'fingerings',
    in: 'any',
    title: 'Recorder fingerings',
    words: 'under the notes show hide',
    edit: toggleRow('showFingerings'),
  },
  {
    kind: 'score',
    button: 'score',
    id: 'noteNames',
    in: 'any',
    title: 'Note names',
    words: 'under the notes show hide',
    edit: toggleRow('showNoteNames'),
  },
  {
    kind: 'measures',
    button: 'measure',
    group: 'measures',
    picture: addedMeasurePicture('after'),
    id: 'addMeasure',
    title: 'Add a measure after',
    name: 'Add after',
    words: 'insert new bar',
    key: 'Ctrl+B',
    edit: (e) => addMeasure(e, 'after'),
  },
  {
    kind: 'measures',
    button: 'measure',
    group: 'measures',
    picture: addedMeasurePicture('before'),
    id: 'addMeasureBefore',
    name: 'Add before',
    title: 'Add a measure before',
    words: 'insert new bar',
    edit: (e) => addMeasure(e, 'before'),
  },
  {
    in: NOTE_CHANGING,
    kind: 'measures',
    button: 'measure',
    group: 'measures',
    picture: DELETED_MEASURE_PICTURE,
    id: 'deleteMeasures',
    name: 'Delete',
    title: 'Delete the selected measures',
    words: 'erase remove bar',
    key: 'Ctrl+Backspace',
    once: true,
    edit: removeMeasures,
  },
  // A score is put in another key to be read as often as to be written, so
  // transposing one that is viewed turns editing on first, which puts Undo in
  // sight.
  ...[...DISTANCES].flatMap(([semitones, distance]) =>
    [1, -1].map((direction) => ({
      kind: 'score' as const,
      button: 'transpose' as const,
      id: `transpose${direction > 0 ? '+' : '-'}${semitones}`,
      in: 'any' as const,
      title: `Transpose ${direction > 0 ? 'up' : 'down'} ${distance}`,
      edit: (editor: Editor) =>
        transpose(setEditing(editor, true), semitones * direction),
    })),
  ),
  ...SIGNATURE_COMMANDS,
  ...LINE_COMMANDS,
  ...INSTRUMENTS.map((instrument): Command => ({
    kind: 'score',
    button: 'score',
    id: `instrument-${instrument}`,
    group: 'instrument',
    oneOf: 'Instrument',
    name: instrument,
    title: `Instrument: ${instrument}`,
    words: 'this part is for',
    isInForce: (editor) => partHere(editor).instrument === instrument,
    act: (shell) => shell.changeInstrument(instrument),
  })),
  {
    kind: 'score',
    button: 'score',
    id: 'partAsScore',
    in: 'any',
    title: 'Part as a new score',
    words: 'extract take arrange one hand voice staff instrument recorder',
    act: (shell) => shell.takePart(),
  },
  {
    kind: 'score',
    button: 'score',
    id: 'makeSong',
    in: 'any',
    title: 'Make a song',
    words: 'sheet of its words lyrics and chord names convert',
    act: (shell) => shell.makeSong(),
  },
  ...SOUND_CHOICES.map((sound): Command => ({
    kind: 'playing',
    button: 'score',
    id: `sound-${sound}`,
    in: 'any',
    oneOf: 'Sound of this part',
    name: SOUND_NAMES[sound],
    words: 'timbre voice tone played as this part',
    title: `Sound: ${SOUND_NAMES[sound].toLowerCase()}`,
    detail: () => detailOf(sound),
    edit: (editor) => chooseSound(editor, sound),
    act: (shell) => shell.fetchSound(sound),
  })),
  ...([1, 2] as const).map((count): Command => ({
    kind: 'score',
    button: 'score',
    oneOf: 'Piano staves',
    title: `Piano staves: ${count === 1 ? 'one' : 'two'}`,
    words: 'single grand staff hand add remove take away other',
    typed: `staves ${count}`,
    isInForce: (editor) => {
      const part = partHere(editor)
      return part.instrument === 'piano' && part.staves.length === count
    },
    edit: (editor) => changeStaffCount(editor, count),
  })),
  {
    kind: 'playing',
    button: 'score',
    id: 'importSound',
    in: 'any',
    title: 'Import a sound',
    words: 'soundfont sf2 sf3 timbre voice instrument',
    act: (shell) => shell.importSound(),
  },
  ...(['soprano', 'alto'] as const).map((size): Command => ({
    kind: 'score',
    button: 'score',
    oneOf: 'Recorder',
    name: size,
    title: `Recorder: ${size}`,
    words: 'this part is for',
    isInForce: (editor) => partHere(editor).recorder?.size === size,
    edit: (editor) => changeRecorderSize(editor, size),
  })),
  ...(['baroque', 'german'] as const).map((system): Command => ({
    in: 'any',
    kind: 'score',
    button: 'score',
    oneOf: 'Recorder fingering',
    title: `Recorder fingering: ${system === 'baroque' ? 'baroque (English)' : 'German'}`,
    isInForce: (editor) => partHere(editor).recorder?.system === system,
    edit: (editor) => showRecorderSystem(editor, system),
  })),
  {
    kind: 'measures',
    button: 'measure',
    group: 'measures',
    isRare: true,
    picture: PICKUP_PICTURE,
    title: 'Pickup measure',
    words: 'upbeat anacrusis as long as its notes',
    isInForce: (editor) =>
      editor.score.measures[selectedSpan(editor).first]?.pickup === true,
    edit: atMeasure((score, measure) =>
      setPickup(score, measure, !score.measures[measure]?.pickup),
    ),
  },
  {
    kind: 'marks',
    button: 'measure',
    group: 'measures',
    title: 'Rehearsal mark',
    words: 'letter number section box place find',
    typed: 'rehearsal',
    ask: 'A letter, a number, or a name.',
    picture: boxedPicture('A'),
    answers: rehearsalAnswers,
    answered: rehearsalAt,
    unanswered: 'Remove the rehearsal mark here',
    edit: rehearsal,
  },
  {
    kind: 'score',
    button: 'score',
    id: 'title',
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
    id: 'composer',
    name: 'Composer',
    title: 'Name the composer',
    typed: 'composer',
    ask: 'Composer',
    answered: ({ score }) => score.composer ?? '',
    words: 'author',
    unanswered: 'Remove the composer’s name',
    edit: nameComposer,
  },
  ...PAGE_TEXT_COMMANDS,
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
    id: 'issues',
    touch: 'score',
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Issues',
    words:
      'check debug show hide list problems errors mistakes that may be wrong',
    key: '!',
    act: (shell) => shell.toggleIssues(),
  },
  {
    id: 'nextIssue',
    in: 'any',
    kind: 'files',
    via: 'issues',
    title: 'Next issue',
    words: 'problem error',
    key: 'F8',
    edit: (editor) => stepIssue(editor, 1),
    act: (shell) => shell.showSource(),
  },
  {
    id: 'previousIssue',
    in: 'any',
    kind: 'files',
    via: 'issues',
    title: 'Previous issue',
    words: 'problem error',
    key: 'Shift+F8',
    edit: (editor) => stepIssue(editor, -1),
    act: (shell) => shell.showSource(),
  },
  {
    kind: 'files',
    via: 'issues',
    title: 'Fine as written',
    words: 'right pass this issue and go to the next',
    key: 'Enter',
    edit: passIssue,
  },
  {
    in: 'any',
    kind: 'files',
    button: 'score',
    id: 'originalPages',
    title: 'Original pages',
    words: 'show hide',
    act: (shell) => shell.toggleSource(),
  },
  {
    kind: 'files',
    button: 'score',
    id: 'removePages',
    title: 'Remove original pages',
    words: 'from this score',
    act: (shell) => shell.detachSource(),
  },
  {
    id: 'shareLink',
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Share a link',
    words: 'send url that holds the score',
    act: (shell) => shell.shareLink(),
  },
  {
    kind: 'files',
    button: 'score',
    id: 'saveCopy',
    in: 'any',
    title: 'Save a copy',
    words: 'as a gakufu file',
    act: (shell) => shell.saveCopy(),
  },
  {
    id: 'duplicate',
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Duplicate',
    words: 'copy second score save as',
    act: (shell) => shell.duplicate(),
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
    touch: 'bar',
    act: (shell) => shell.closeScore(),
  },
]
