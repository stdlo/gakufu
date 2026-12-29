// The marks that say how a score is played and which way through it goes:
// hairpins, the pedal, octave lines, tempo words, and the signs and words of jumps.

import {
  areTempoWords,
  JUMP_WORDS,
  measureMetaAt,
  MOST_TEMPO_WORDS,
  readTempoWords,
  setMeasureMeta,
  type Jump,
  type MeasureMeta,
} from '@gakufu/core'
import { pedal, swell } from './changes.ts'
import type { Command } from './command.ts'
import {
  apply,
  refuse,
  selectedSpan,
  type Editor,
  type ModeName,
} from './editor.ts'
import { fewerLedgers, octaveLine } from './octaveLineChanges.ts'

// A hairpin, a pedal, or an octave line goes over the notes that are
// selected, which Normal and Measures have.
const OVER_SELECTION: ModeName[] = ['normal', 'measures']

// Sets the tempo words of the first selected measure, or with none removes
// them.
export function setTempoWords(editor: Editor, answer: string): Editor {
  const { first } = selectedSpan(editor)
  const meta = measureMetaAt(editor.score, first)
  const words = answer.trim().replaceAll(/\s+/g, ' ')
  if (words === '') {
    return meta.tempoWords === undefined
      ? refuse(editor, 'This measure has no tempo words.')
      : apply(editor, (score) =>
          setMeasureMeta(score, first, { tempoWords: undefined }),
        )
  }
  if (!areTempoWords(words)) {
    return refuse(
      editor,
      `Tempo words are at most ${MOST_TEMPO_WORDS} letters long.`,
    )
  }
  const written = apply(editor, (score) =>
    setMeasureMeta(score, first, { tempoWords: words }),
  )
  const givesNoSpeed =
    meta.tempo === undefined && readTempoWords(words) === undefined
  return givesNoSpeed && written.score !== editor.score
    ? {
        ...written,
        notice:
          `“${words}” gives no speed of its own. Type the beats a minute ` +
          'to set one, as in “tempo 72”.',
      }
    : written
}

// Puts words such as "rit." over the first selected measure, or removes them
// when they are there.
function toggleTempoWords(words: string) {
  return (editor: Editor): Editor => {
    const { first } = selectedSpan(editor)
    const has = measureMetaAt(editor.score, first).tempoWords === words
    return setTempoWords(editor, has ? '' : words)
  }
}

type Sign = 'segno' | 'coda' | 'toCoda' | 'fine'

// A sign stands at the start of the first selected measure, and what is
// played to or jumped from at the end of the last.
function toggleSign(sign: Sign) {
  return (editor: Editor): Editor => {
    const { first, last } = selectedSpan(editor)
    const measure = sign === 'segno' || sign === 'coda' ? first : last
    return apply(editor, (score) =>
      setMeasureMeta(score, measure, {
        [sign]: !score.measures[measure]?.[sign],
      }),
    )
  }
}

function toggleJump(jump: Jump) {
  return (editor: Editor): Editor => {
    const { last } = selectedSpan(editor)
    const has = editor.score.measures[last]?.jump === jump
    const change: Partial<MeasureMeta> = { jump: has ? undefined : jump }
    return apply(editor, (score) => setMeasureMeta(score, last, change))
  }
}

const SIGNS: [Sign, string, string][] = [
  ['segno', 'Segno', 'segno'],
  ['coda', 'Coda sign', 'coda'],
  ['toCoda', 'To Coda', 'to coda'],
  ['fine', 'Fine', 'fine'],
]

const JUMPS = Object.keys(JUMP_WORDS) as Jump[]

export const MARK_COMMANDS: Command[] = [
  {
    kind: 'marks',
    button: 'edit',
    id: 'crescendo',
    in: OVER_SELECTION,
    title: 'Crescendo: on or off',
    words: 'louder dynamics volume hairpin swell',
    key: '<',
    edit: (editor) => swell(editor, 'crescendo'),
  },
  {
    kind: 'marks',
    button: 'edit',
    id: 'diminuendo',
    in: OVER_SELECTION,
    title: 'Diminuendo: on or off',
    words: 'softer quieter dynamics volume hairpin decrescendo',
    key: '>',
    edit: (editor) => swell(editor, 'diminuendo'),
  },
  {
    kind: 'marks',
    button: 'edit',
    id: 'pedal',
    in: OVER_SELECTION,
    on: 'piano',
    title: 'Pedal: on or off',
    words: 'sustain',
    key: 'Shift+P',
    edit: pedal,
  },
  {
    kind: 'marks',
    button: 'marks',
    id: 'octave-line-8va',
    in: OVER_SELECTION,
    name: '8va',
    title: '8va, an octave line over the staff: on or off',
    words: 'ottava higher high ledger',
    said: '8va',
    edit: (editor) => octaveLine(editor, '8va'),
  },
  {
    kind: 'marks',
    button: 'marks',
    id: 'octave-line-8vb',
    in: OVER_SELECTION,
    name: '8vb',
    title: '8vb, an octave line under the staff: on or off',
    words: 'ottava bassa lower low ledger',
    said: '8vb',
    edit: (editor) => octaveLine(editor, '8vb'),
  },
  {
    kind: 'marks',
    button: 'marks',
    id: 'octave-line-15ma',
    in: OVER_SELECTION,
    name: '15ma',
    title: '15ma, a line of two octaves over the staff: on or off',
    words: 'quindicesima higher high ledger',
    said: '15ma',
    edit: (editor) => octaveLine(editor, '15ma'),
  },
  {
    kind: 'marks',
    button: 'marks',
    id: 'octave-line-15mb',
    in: OVER_SELECTION,
    name: '15mb',
    title: '15mb, a line of two octaves under the staff: on or off',
    words: 'quindicesima bassa lower low ledger',
    said: '15mb',
    edit: (editor) => octaveLine(editor, '15mb'),
  },
  {
    kind: 'marks',
    button: 'marks',
    in: OVER_SELECTION,
    name: 'Fewer ledger lines',
    title: 'Fewer ledger lines here',
    words: 'octave ottava 8va 8vb high low',
    edit: fewerLedgers,
  },
  {
    kind: 'signature',
    button: 'measure',
    name: 'Tempo words',
    title: 'Tempo words here',
    ask: 'Words such as Allegro, rit., or a tempo (empty removes them)',
    answered: (editor) =>
      measureMetaAt(editor.score, selectedSpan(editor).first).tempoWords ?? '',
    words: 'speed slower faster',
    unanswered: 'Remove the tempo words here',
    edit: setTempoWords,
  },
  ...['rit.', 'accel.', 'a tempo'].map((words): Command => ({
    kind: 'signature',
    button: 'measure',
    name: words,
    title: `Tempo words here: ${words}, on or off`,
    words: 'speed slower faster ritardando accelerando',
    said: words.replace('.', ''),
    edit: toggleTempoWords(words),
  })),
  ...SIGNS.map(([sign, name, said]): Command => ({
    kind: 'repeats',
    button: 'measure',
    name,
    title: `${name} here: on or off`,
    said,
    edit: toggleSign(sign),
  })),
  ...JUMPS.map((jump): Command => ({
    kind: 'repeats',
    button: 'measure',
    name: JUMP_WORDS[jump],
    title: `${JUMP_WORDS[jump]} here: on or off`,
    said: JUMP_WORDS[jump].replaceAll('.', '').toLowerCase(),
    edit: toggleJump(jump),
  })),
]
