// The marks that say how a score is played and which way through it goes:
// hairpins, the pedal, octave lines, and the signs and words of jumps.

import {
  areTempoWords,
  JUMP_WORDS,
  measureMetaAt,
  MOST_TEMPO_WORDS,
  readTempoWords,
  setMeasureMeta,
  type Jump,
  type OctaveLineKind,
} from '@gakufu/core'
import { isPedalled, isSwelling, pedal, swell } from './changes.ts'
import type { Command } from './command.ts'
import {
  apply,
  refuse,
  selectedSpan,
  type Editor,
  type ModeName,
} from './editor.ts'
import {
  fewerLedgers,
  isUnderOctaveLine,
  octaveLine,
} from './octaveLineChanges.ts'
import {
  FEWER_LEDGERS_PICTURE,
  HAIRPIN_PICTURE,
  octaveLinePicture,
  SIGN,
  signAlone,
  wordsPicture,
} from './pictures.ts'

// A hairpin, a pedal, or an octave line goes over the notes that are
// selected, which Normal and Measures have.
const OVER_SELECTION: ModeName[] = ['normal', 'measures']

// Sets the tempo words of a measure, or with none removes them.
export function setTempoWords(
  editor: Editor,
  answer: string,
  measure: number,
): Editor {
  const meta = measureMetaAt(editor.score, measure)
  const words = answer.trim().replaceAll(/\s+/g, ' ')
  if (words === '') {
    return meta.tempoWords === undefined
      ? refuse(editor, 'This measure has no tempo words.')
      : apply(editor, (score) =>
          setMeasureMeta(score, measure, { tempoWords: undefined }),
        )
  }
  if (!areTempoWords(words)) {
    return refuse(
      editor,
      `Tempo words are at most ${MOST_TEMPO_WORDS} letters long.`,
    )
  }
  const written = apply(editor, (score) =>
    setMeasureMeta(score, measure, { tempoWords: words }),
  )
  const givesNoSpeed =
    meta.tempo === undefined && readTempoWords(words) === undefined
  return givesNoSpeed && written.score !== editor.score
    ? {
        ...written,
        notice: `“${words}” sets no speed. Type one, as “tempo 72”.`,
      }
    : written
}

type Sign = 'segno' | 'coda' | 'toCoda' | 'fine'

// A sign stands at the start of the first selected measure, and what is
// played to or jumped from at the end of the last.
function placeOf(editor: Editor, sign: Sign): number {
  const { first, last } = selectedSpan(editor)
  return sign === 'segno' || sign === 'coda' ? first : last
}

function hasSign(editor: Editor, sign: Sign): boolean {
  return editor.score.measures[placeOf(editor, sign)]?.[sign] === true
}

function toggleSign(editor: Editor, sign: Sign): Editor {
  const has = hasSign(editor, sign)
  return apply(editor, (score) =>
    setMeasureMeta(score, placeOf(editor, sign), { [sign]: !has }),
  )
}

function hasJump(editor: Editor, jump: Jump): boolean {
  return editor.score.measures[selectedSpan(editor).last]?.jump === jump
}

function toggleJump(editor: Editor, jump: Jump): Editor {
  const change = { jump: hasJump(editor, jump) ? undefined : jump }
  return apply(editor, (score) =>
    setMeasureMeta(score, selectedSpan(editor).last, change),
  )
}

type Signed = Pick<
  Command,
  'name' | 'title' | 'typed' | 'words' | 'picture'
> & { sign: Sign }

const SIGNS: Signed[] = [
  {
    sign: 'segno',
    name: 'Sign (segno)',
    title: 'Segno here',
    typed: 'segno',
    words: 'sign repeat from go back to',
    picture: signAlone(SIGN.segno),
  },
  {
    sign: 'coda',
    name: 'Coda',
    title: 'Coda sign here',
    typed: 'coda',
    words: 'sign ending go on to',
    picture: signAlone(SIGN.coda, 26),
  },
  {
    sign: 'toCoda',
    name: 'Go to the coda',
    title: 'To Coda here',
    typed: 'to coda',
    words: 'jump sign ending',
    picture: wordsPicture('To Coda', true),
  },
  {
    sign: 'fine',
    name: 'The end',
    title: 'Fine here',
    typed: 'fine',
    words: 'end stop finish last',
    picture: wordsPicture('Fine', true),
  },
]

// Each jump in plain words.
const JUMPS: Record<Jump, Pick<Command, 'name' | 'isRare'>> = {
  dcAlFine: { name: 'From start to Fine' },
  dsAlCoda: { name: 'From sign to coda' },
  dc: { name: 'From the start', isRare: true },
  dcAlCoda: { name: 'From start to coda', isRare: true },
  ds: { name: 'From the sign', isRare: true },
  dsAlFine: { name: 'From sign to Fine', isRare: true },
}

const OCTAVE_LINES: (Pick<Command, 'name' | 'words' | 'isRare'> & {
  line: OctaveLineKind
})[] = [
  {
    line: '8va',
    name: 'Octave higher',
    words: 'ottava high ledger octave line over the staff',
  },
  {
    line: '8vb',
    name: 'Octave lower',
    words: 'ottava bassa low ledger octave line under the staff',
  },
  {
    line: '15ma',
    name: 'Two octaves higher',
    words: 'quindicesima high ledger line of two octaves over the staff',
    isRare: true,
  },
  {
    line: '15mb',
    name: 'Two octaves lower',
    words: 'quindicesima bassa low ledger line of two octaves under the staff',
    isRare: true,
  },
]

export const MARK_COMMANDS: Command[] = [
  {
    kind: 'marks',
    button: 'marks',
    group: 'loud',
    id: 'crescendo',
    picture: HAIRPIN_PICTURE.crescendo,
    isInForce: (editor) => isSwelling(editor, 'crescendo'),
    touch: 'putOn',
    in: OVER_SELECTION,
    title: 'Crescendo',
    words: 'louder growing dynamics volume hairpin swell',
    key: '<',
    edit: (editor) => swell(editor, 'crescendo'),
  },
  {
    kind: 'marks',
    button: 'marks',
    group: 'loud',
    id: 'diminuendo',
    picture: HAIRPIN_PICTURE.diminuendo,
    isInForce: (editor) => isSwelling(editor, 'diminuendo'),
    touch: 'putOn',
    in: OVER_SELECTION,
    title: 'Diminuendo',
    words: 'softer quieter fading dynamics volume hairpin decrescendo',
    key: '>',
    edit: (editor) => swell(editor, 'diminuendo'),
  },
  {
    kind: 'marks',
    button: 'marks',
    group: 'joined',
    id: 'pedal',
    picture: signAlone(SIGN.pedal, 26),
    isInForce: isPedalled,
    touch: 'putOn',
    in: OVER_SELECTION,
    on: 'piano',
    title: 'Pedal',
    words: 'sustain hold down ped foot',
    key: 'Shift+P',
    edit: pedal,
  },
  ...OCTAVE_LINES.map(({ line, ...said }): Command => ({
    kind: 'marks',
    button: 'marks',
    group: 'octaves',
    ...said,
    id: `octave-line-${line}`,
    in: OVER_SELECTION,
    title: line,
    picture: octaveLinePicture(line),
    isInForce: (editor) => isUnderOctaveLine(editor, line),
    edit: (editor) => octaveLine(editor, line),
  })),
  {
    kind: 'marks',
    button: 'marks',
    group: 'octaves',
    isRare: true,
    in: OVER_SELECTION,
    name: 'Fewer ledger lines',
    title: 'Fewer ledger lines here',
    words: 'octave ottava 8va 8vb high low',
    typed: 'fewer ledger lines',
    picture: FEWER_LEDGERS_PICTURE,
    edit: fewerLedgers,
  },
  ...SIGNS.map(({ sign, ...said }): Command => ({
    kind: 'repeats',
    button: 'measure',
    group: 'jumps',
    ...said,
    isInForce: (editor) => hasSign(editor, sign),
    edit: (editor) => toggleSign(editor, sign),
  })),
  ...(Object.keys(JUMP_WORDS) as Jump[]).map((jump): Command => ({
    kind: 'repeats',
    button: 'measure',
    group: 'jumps',
    ...JUMPS[jump],
    title: `${JUMP_WORDS[jump]} here`,
    words: 'jump repeat again back beginning da capo dal segno',
    typed: JUMP_WORDS[jump].replaceAll('.', '').toLowerCase(),
    picture: wordsPicture(JUMP_WORDS[jump], true),
    isInForce: (editor) => hasJump(editor, jump),
    edit: (editor) => toggleJump(editor, jump),
  })),
]
