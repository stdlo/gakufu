// The marks that say how a score is played and which way through it goes:
// hairpins, the pedal, tempo words, and the signs and words of jumps.

import {
  areTempoWords,
  JUMP_WORDS,
  jumpProblem,
  measureMetaAt,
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

// A hairpin or a pedal goes over the notes that are selected, which Normal
// and Measures have.
const OVER_SELECTION: ModeName[] = ['normal', 'measures']

// What is said when a score's jumps cannot be followed, after why.
export function straightThrough(problem: string): string {
  return `This score is played straight through: ${problem}`
}

// Changes the measures and says so when the change leaves jumps that
// cannot be followed.
function applyToRoad(
  editor: Editor,
  edit: Parameters<typeof apply>[1],
): Editor {
  const changed = apply(editor, edit)
  const problem = jumpProblem(changed.score.measures)
  return problem && problem !== jumpProblem(editor.score.measures)
    ? { ...changed, notice: straightThrough(problem) }
    : changed
}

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
  const givesNoSpeed =
    meta.tempo === undefined && readTempoWords(words) === undefined
  if (givesNoSpeed || !areTempoWords(words)) {
    return refuse(
      editor,
      `“${words}” names no tempo: a word such as Allegro or Andante does, ` +
        'and so do rit., accel., and a tempo. Other words need the beats a ' +
        'minute set first, as in “tempo 72”.',
    )
  }
  return apply(editor, (score) =>
    setMeasureMeta(score, first, { tempoWords: words }),
  )
}

type Sign = 'segno' | 'coda' | 'toCoda' | 'fine'

// A sign stands at the start of the first selected measure, and what is
// played to or jumped from at the end of the last.
function toggleSign(sign: Sign) {
  return (editor: Editor): Editor => {
    const { first, last } = selectedSpan(editor)
    const measure = sign === 'segno' || sign === 'coda' ? first : last
    return applyToRoad(editor, (score) =>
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
    return applyToRoad(editor, (score) => setMeasureMeta(score, last, change))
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
    id: 'crescendo',
    in: OVER_SELECTION,
    title: 'Crescendo: on or off',
    key: '<',
    edit: (editor) => swell(editor, 'crescendo'),
  },
  {
    id: 'diminuendo',
    in: OVER_SELECTION,
    title: 'Diminuendo: on or off',
    key: '>',
    edit: (editor) => swell(editor, 'diminuendo'),
  },
  {
    id: 'pedal',
    in: OVER_SELECTION,
    on: 'piano',
    title: 'Pedal: on or off',
    key: 'Shift+P',
    edit: pedal,
  },
  {
    title: 'Tempo words for this measure',
    ask: 'Words such as Allegro, rit., or a tempo (empty removes them)',
    unanswered: 'Remove the tempo words here',
    edit: setTempoWords,
  },
  ...['rit.', 'accel.', 'a tempo'].map((words): Command => ({
    title: `Tempo words: ${words}`,
    said: words.replace('.', ''),
    edit: (editor) => setTempoWords(editor, words),
  })),
  ...SIGNS.map(([sign, name, said]): Command => ({
    title: `${name} here: on or off`,
    said,
    edit: toggleSign(sign),
  })),
  ...JUMPS.map((jump): Command => ({
    title: `${JUMP_WORDS[jump]} here: on or off`,
    said: JUMP_WORDS[jump].replaceAll('.', '').toLowerCase(),
    edit: toggleJump(jump),
  })),
]
