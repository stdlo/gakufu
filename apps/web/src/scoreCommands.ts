// What is set for the score or from a measure on, and what the app does
// with the whole score.

import {
  FASTEST_TEMPO,
  SLOWEST_TEMPO,
  eventAt,
  measureMetaAt,
  quartersIn,
  setClef,
  setDynamic,
  setKey,
  setMeasureMeta,
  setPickup,
  setTime,
  tempoBeatOf,
  type Clef,
  type Dynamic,
  type Score,
} from '@gakufu/core'
import { addMeasure, removeMeasures, transpose } from './changes.ts'
import {
  changeInstrument,
  changeRecorderSize,
  showRecorderSystem,
} from './partChanges.ts'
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
import { setTempoWords } from './markCommands.ts'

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

// Changes the score at the first of the selected measures, which is where
// something set from here on starts.
function atMeasure(
  change: (score: Score, measure: number, editor: Editor) => Score,
): (editor: Editor) => Editor {
  return (editor) =>
    apply(editor, (score) => change(score, selectedSpan(editor).first, editor))
}

// Sets how many beats a minute are played from the selection on, counted in
// the beat of the measure, or the words that say how fast. With neither it
// removes the tempo there, its number and its words.
function setTempo(editor: Editor, answer: string): Editor {
  const { first } = selectedSpan(editor)
  const meta = measureMetaAt(editor.score, first)
  const typed = answer.trim()
  if (typed === '') {
    return meta.tempo === undefined && meta.tempoWords === undefined
      ? refuse(editor, 'No tempo is set in this measure.')
      : apply(editor, (score) =>
          setMeasureMeta(score, first, {
            tempo: undefined,
            tempoWords: undefined,
          }),
        )
  }
  // What starts with a letter is the words of a tempo.
  if (/^\p{L}/u.test(typed)) return setTempoWords(editor, typed)
  const quarters = quartersIn(tempoBeatOf(meta))
  const tempo = /^\d+(\.\d+)?$/.test(typed) ? Number(typed) * quarters : NaN
  if (!(tempo >= SLOWEST_TEMPO && tempo <= FASTEST_TEMPO)) {
    const least = Math.ceil(SLOWEST_TEMPO / quarters)
    const most = Math.floor(FASTEST_TEMPO / quarters)
    return refuse(
      editor,
      `A tempo is a number of beats a minute, from ${least} to ${most}.`,
    )
  }
  return apply(editor, (score) => setMeasureMeta(score, first, { tempo }))
}

// The tempo set in the first selected measure, in its beat or in words.
function tempoAt(editor: Editor): string {
  const meta = measureMetaAt(editor.score, selectedSpan(editor).first)
  if (meta.tempo === undefined) return meta.tempoWords ?? ''
  return String(Number((meta.tempo / quartersIn(tempoBeatOf(meta))).toFixed(2)))
}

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
    button: 'options',
    id: 'tablature',
    in: 'any',
    title: 'Guitar tablature under the staff: show or hide',
    key: 'Shift+T',
    edit: toggleRow('showTab'),
  },
  {
    kind: 'score',
    button: 'options',
    id: 'fingerings',
    in: 'any',
    title: 'Recorder fingerings under the notes: show or hide',
    edit: toggleRow('showFingerings'),
  },
  {
    kind: 'score',
    button: 'options',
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
  ...KEY_NAMES.map((name, index) => ({
    kind: 'signature' as const,
    button: 'measure' as const,
    oneOf: 'Key from here',
    title: `Key from here: ${name}`,
    words: 'key signature sharps flats',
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
    kind: 'signature' as const,
    button: 'measure' as const,
    oneOf: 'Time from here',
    title: `Time from here: ${time}`,
    words: 'time signature meter metre beats',
    typed: `time ${time}`,
    edit: atMeasure((score, measure) => {
      const [beats, beatType] = time.split('/').map(Number)
      return beats && beatType
        ? setTime(score, measure, { beats, beatType })
        : score
    }),
  })),
  ...CLEFS.map(([clef, name, typed]) => ({
    kind: 'signature' as const,
    button: 'measure' as const,
    oneOf: 'Clef from here',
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
    kind: 'signature',
    button: 'measure',
    name: 'Tempo',
    title: 'Tempo here',
    typed: 'tempo',
    ask: 'Tempo, in beats a minute or in words such as Allegro (empty removes it)',
    answered: tempoAt,
    words: 'speed slower faster bpm metronome',
    unanswered: 'Remove the tempo here',
    edit: setTempo,
  },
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
    oneOf: 'Instrument',
    name: instrument,
    title: `Instrument: this part is for ${instrument}`,
    edit: (editor) => changeInstrument(editor, instrument),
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
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Print, or export PDF',
    key: 'Ctrl+P',
    act: (shell) => shell.print(),
  },
  {
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Next problem',
    key: 'F8',
    act: (shell) => shell.goToProblem(1),
  },
  {
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Previous problem',
    key: 'Shift+F8',
    act: (shell) => shell.goToProblem(-1),
  },
  {
    kind: 'files',
    button: 'score',
    title: 'This measure is right: go to the next problem',
    key: 'Enter',
    act: (shell) => shell.passMeasure(),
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
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Share a link that holds the score',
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
    in: 'any',
    kind: 'files',
    button: 'score',
    title: 'Export MusicXML',
    act: (shell) => shell.exportMusicXml(),
  },
  {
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
