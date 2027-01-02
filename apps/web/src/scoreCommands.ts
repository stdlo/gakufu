// What is set for the score, and what the app does with the whole of it.

import { partAt, setPickup, type Part } from '@gakufu/core'
import {
  addMeasure,
  removeMeasures,
  transpose,
  transposeScore,
} from './changes.ts'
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
import { APP_PAGES } from './more/appPages.ts'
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

// How far a score is usually transposed, in semitones, and what that is called.
const DISTANCES: [semitones: number, name: string][] = [
  [1, 'a semitone'],
  [2, 'a tone'],
  [3, '3 semitones'],
  [4, '4 semitones'],
  [5, '5 semitones'],
  [6, '6 semitones'],
  [12, 'an octave'],
]
const FURTHEST = 12

// A score is put in another key to be read as often as to be written, so
// transposing one that is viewed turns editing on first, which puts Undo in
// sight.
function transposeAsked(editor: Editor, answer: string): Editor {
  const semitones = Number(answer.trim() || NaN)
  const isNear = Number.isInteger(semitones) && Math.abs(semitones) <= FURTHEST
  if (!isNear || semitones === 0) {
    return refuse(
      editor,
      `Type how many semitones, from -${FURTHEST} to ${FURTHEST}.`,
    )
  }
  return transpose(setEditing(editor, true), semitones)
}

// The same for the whole score, whatever is selected in it, as the sheet about
// the score has it.
export const TRANSPOSE_SCORE: Command = {
  kind: 'score',
  in: 'any',
  title: 'Transpose',
  edit: (editor, answer) =>
    transposeScore(setEditing(editor, true), Number(answer)),
}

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
    title: 'Play in',
    words: 'from a midi instrument microphone record',
    act: (shell) => shell.openPlayIn(),
  },
  {
    kind: 'fingers',
    button: 'top',
    id: 'panel',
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
    id: 'more',
    in: 'any',
    title: 'More',
    formerly: ['Options'],
    words: 'everything about the score',
    appKey: 'Ctrl+,',
    act: (shell) => shell.openMore(),
  },
  ...APP_PAGES.map(({ title, words, way }): Command => ({
    kind: 'app',
    button: 'top',
    in: 'any',
    title,
    words,
    act: (shell) => shell.openMore(...way),
  })),
  {
    kind: 'app',
    button: 'top',
    id: 'help',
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
  {
    kind: 'score',
    id: 'transpose',
    in: 'any',
    button: 'more',
    title: 'Transpose',
    typed: 'transpose',
    ask: 'Semitones, as 2 or -3',
    answers: () =>
      DISTANCES.flatMap(([semitones, name]) => [
        { answer: String(semitones), name: `up ${name}` },
        { answer: String(-semitones), name: `down ${name}` },
      ]),
    words: 'key higher lower half steps',
    edit: transposeAsked,
  },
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
    title: 'Turn into a one-part score',
    formerly: ['Part as a new score'],
    words: 'extract take arrange one hand voice staff instrument recorder',
    act: (shell) => shell.takePart(),
  },
  {
    kind: 'score',
    button: 'score',
    id: 'makeSong',
    in: 'any',
    title: 'Turn into a song',
    formerly: ['Make a song'],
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
    title: 'Save a copy as PDF, or print',
    formerly: ['Print, or export PDF'],
    key: 'Ctrl+P',
    act: (shell) => shell.print(),
  },
  {
    id: 'issues',
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Issues',
    words:
      'check scan debug show hide list problems errors mistakes that may be wrong',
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
    act: (shell) => shell.showIssues(),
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
    act: (shell) => shell.showIssues(),
  },
  {
    id: 'passIssue',
    kind: 'files',
    via: 'issues',
    title: 'It’s right',
    words: 'fine as written pass this issue and go to the next',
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
    title: 'Share',
    formerly: ['Share a link'],
    words: 'a link send url that holds the score',
    act: (shell) => shell.shareLink(),
  },
  {
    kind: 'files',
    button: 'score',
    id: 'saveCopy',
    in: 'any',
    title: 'Save a copy as a Gakufu file',
    formerly: ['Save a copy'],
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
    title: 'Save a copy as MusicXML',
    formerly: ['Export MusicXML'],
    act: (shell) => shell.exportMusicXml(),
  },
  {
    id: 'exportMidi',
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Save a copy as MIDI',
    formerly: ['Export MIDI'],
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
