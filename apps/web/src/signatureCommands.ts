// What is set from a measure on: the key, the time, the clef, and the tempo.

import {
  cursorAt,
  FASTEST_TEMPO,
  measureMetaAt,
  quartersIn,
  setClef,
  setKey,
  setMeasureMeta,
  setTime,
  SLOWEST_TEMPO,
  tempoBeatOf,
  type Clef,
  type Cursor,
  type Score,
} from '@gakufu/core'
import type { Command } from './command.ts'
import {
  apply,
  here,
  refuse,
  selected,
  selectedSpan,
  type Editor,
} from './editor.ts'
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
// Each clef, its name, and the word it is typed by.
const CLEFS: [Clef, string, string][] = [
  ['treble', 'treble', 'treble'],
  ['bass', 'bass', 'bass'],
  ['treble8vb', 'treble 8vb (guitar)', 'guitar'],
  ['treble8va', 'treble 8va (soprano)', 'soprano'],
]

// Changes the score at the first of the selected measures, which is where
// something set from here on starts.
export function atMeasure(
  change: (score: Score, measure: number) => Score,
): (editor: Editor) => Editor {
  return (editor) =>
    apply(editor, (score) => change(score, selectedSpan(editor).first))
}

// Where a clef set from here on starts: at the first selected measure in
// Measures, on the staff the selection was begun on when both are selected, and
// otherwise at the first selected note or rest, before which it is drawn.
function clefPlace(editor: Editor): Omit<Cursor, 'voice'> | undefined {
  const at = here(editor)
  if (editor.mode.name === 'measures') {
    return at && { ...at, measure: selectedSpan(editor).first, tick: 0 }
  }
  const [first = at] = selected(editor)
  return first && cursorAt(editor.score, first)
}

// Sets the clef of the selection's staff from where the selection starts, up
// to the staff's next change of clef.
function setClefHere(editor: Editor, clef: Clef): Editor {
  const from = clefPlace(editor)
  if (!from) return editor
  const place = { part: from.part, staff: from.staff, measure: from.measure }
  const changed = setClef(editor.score, place, clef, from.tick)
  return changed === editor.score
    ? refuse(editor, 'This staff is in that clef here already.')
    : apply(editor, () => changed)
}

// Sets how many beats a minute are played from a measure on, counted in the
// measure's beat, or the words that say how fast. With neither it removes the
// tempo there, its number and its words.
function setTempo(editor: Editor, answer: string, measure: number): Editor {
  const meta = measureMetaAt(editor.score, measure)
  const typed = answer.trim()
  if (typed === '') {
    return meta.tempo === undefined && meta.tempoWords === undefined
      ? refuse(editor, 'No tempo is set in this measure.')
      : apply(editor, (score) =>
          setMeasureMeta(score, measure, {
            tempo: undefined,
            tempoWords: undefined,
          }),
        )
  }
  // What starts with a letter is the words of a tempo.
  if (/^\p{L}/u.test(typed)) return setTempoWords(editor, typed, measure)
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
  return apply(editor, (score) => setMeasureMeta(score, measure, { tempo }))
}

// The tempo set in a measure, in its beat or in words.
function tempoAt({ score }: Editor, measure: number): string {
  const meta = measureMetaAt(score, measure)
  if (meta.tempo === undefined) return meta.tempoWords ?? ''
  return String(Number((meta.tempo / quartersIn(tempoBeatOf(meta))).toFixed(2)))
}

export const SIGNATURE_COMMANDS: Command[] = [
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
    id: `clef-${typed}`,
    title: `Clef from here: ${name}`,
    words: `octave ${clef.endsWith('8va') ? 'higher recorder' : 'lower'}`,
    typed: `clef ${typed}`,
    edit: (editor: Editor) => setClefHere(editor, clef),
  })),
  {
    kind: 'signature',
    button: 'measure',
    name: 'Tempo',
    title: 'Tempo here',
    typed: 'tempo',
    ask: 'Tempo: beats a minute, or a word. Empty removes it.',
    answered: (editor) => tempoAt(editor, selectedSpan(editor).first),
    words: 'speed slower faster bpm metronome',
    unanswered: 'Remove the tempo here',
    edit: (editor, answer) =>
      setTempo(editor, answer, selectedSpan(editor).first),
  },
  {
    kind: 'signature',
    button: 'score',
    id: 'startingTempo',
    name: 'Tempo',
    title: 'Tempo at the start',
    ask: 'Beats a minute, or a word such as Allegro.',
    answered: (editor) => tempoAt(editor, 0),
    words: 'speed slower faster bpm metronome',
    edit: (editor, answer) => setTempo(editor, answer, 0),
  },
]
