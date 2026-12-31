// What is set from a measure on: the key, the time, the clef, and the tempo.

import {
  areTempoWords,
  clefAt,
  cursorAt,
  FASTEST_TEMPO,
  measureMetaAt,
  quartersIn,
  readTempoWords,
  setClef,
  setKey,
  setMeasureMeta,
  setTime,
  SLOWEST_TEMPO,
  staffMeasureAt,
  tempoBeatOf,
  type Clef,
  type Cursor,
  type Score,
} from '@gakufu/core'
import type { Answer, Command } from './command.ts'
import {
  apply,
  here,
  refuse,
  selected,
  selectedSpan,
  type Editor,
} from './editor.ts'
import { setTempoWords } from './markCommands.ts'
import {
  clefPicture,
  keyPicture,
  tempoPicture,
  timePicture,
  wordsPicture,
  type Picture,
} from './pictures.ts'

// The keys by how many sharps they have, or how many flats as less than none:
// the plain one, those with sharps, and those with flats, each with one more
// than the one before it.
const KEYS: [fifths: number, name: string][] = [
  [0, 'C major, A minor'],
  [1, 'G major, E minor'],
  [2, 'D major, B minor'],
  [3, 'A major, F♯ minor'],
  [4, 'E major, C♯ minor'],
  [5, 'B major, G♯ minor'],
  [6, 'F♯ major, D♯ minor'],
  [7, 'C♯ major, A♯ minor'],
  [-1, 'F major, D minor'],
  [-2, 'B♭ major, G minor'],
  [-3, 'E♭ major, C minor'],
  [-4, 'A♭ major, F minor'],
  [-5, 'D♭ major, B♭ minor'],
  [-6, 'G♭ major, E♭ minor'],
  [-7, 'C♭ major, A♭ minor'],
]

const TIMES: [beats: number, beatType: number][] = [
  [2, 4],
  [3, 4],
  [4, 4],
  [5, 4],
  [6, 4],
  [2, 2],
  [3, 8],
  [6, 8],
  [9, 8],
  [12, 8],
]

// Each clef, its name, the word it is typed by, and its picture.
const CLEFS: [clef: Clef, name: string, typed: string, picture: Picture][] = [
  ['treble', 'treble', 'treble', clefPicture('\uE050', 25)],
  ['bass', 'bass', 'bass', clefPicture('\uE062', 15)],
  ['treble8vb', 'treble 8vb (guitar)', 'guitar', clefPicture('\uE052', 25)],
  ['treble8va', 'treble 8va (soprano)', 'soprano', clefPicture('\uE053', 25)],
]

// The usual words for how fast, each with the number it is played at when it
// has none, and what it means.
const TEMPOS: [words: string, meaning: string][] = [
  ['Largo', 'very slow, broad'],
  ['Adagio', 'slow, at ease'],
  ['Andante', 'walking'],
  ['Moderato', 'medium'],
  ['Allegro', 'fast, lively'],
  ['Vivace', 'very fast, bright'],
  ['Presto', 'very fast'],
]
const NUMBERS = [60, 80, 100, 120]

function tempoAnswers(): Answer[] {
  return [
    ...TEMPOS.map(([words, meaning]) => ({
      answer: words,
      name: words,
      meaning,
    })),
    ...NUMBERS.map((number) => ({
      answer: String(number),
      name: `${number} a minute`,
      picture: tempoPicture(String(number)),
    })),
  ]
}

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

// The clef in force where one would be set.
function clefHere(editor: Editor): Clef | undefined {
  const at = clefPlace(editor)
  return at && clefAt(staffMeasureAt(editor.score, at), at.tick)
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

// Sets the tempo a score opens at: beats a minute, or words that have a speed of
// their own, which takes the place of the number. Any others would leave the
// score as fast as it was.
function setStartingTempo(editor: Editor, answer: string): Editor {
  const typed = answer.trim().replaceAll(/\s+/g, ' ')
  if (/^[^\p{L}]/u.test(typed)) return setTempo(editor, typed, 0)
  if (!areTempoWords(typed) || readTempoWords(typed)?.kind !== 'tempo') {
    const why = typed && `“${typed}” is no tempo. `
    return refuse(
      editor,
      `${why}Type beats a minute, or a word such as Allegro.`,
    )
  }
  return apply(editor, (score) =>
    setMeasureMeta(score, 0, { tempo: undefined, tempoWords: typed }),
  )
}

// The tempo set in a measure, in its beat or in words.
function tempoAt({ score }: Editor, measure: number): string {
  const meta = measureMetaAt(score, measure)
  if (meta.tempo === undefined) return meta.tempoWords ?? ''
  return String(Number((meta.tempo / quartersIn(tempoBeatOf(meta))).toFixed(2)))
}

// The words of a gradual change of the tempo, and back from one.
const CHANGES_OF_TEMPO: [words: string, name: string][] = [
  ['rit.', 'Slow down'],
  ['accel.', 'Speed up'],
  ['a tempo', 'Back to the tempo'],
]

function tempoWordsHere(editor: Editor): string | undefined {
  return measureMetaAt(editor.score, selectedSpan(editor).first).tempoWords
}

// Puts words such as "rit." over the first selected measure, or removes them
// when they are there.
function toggleTempoWords(editor: Editor, words: string): Editor {
  const has = tempoWordsHere(editor) === words
  return setTempoWords(editor, has ? '' : words, selectedSpan(editor).first)
}

export const SIGNATURE_COMMANDS: Command[] = [
  ...KEYS.map(([fifths, name]) => ({
    kind: 'signature' as const,
    button: 'measure' as const,
    group: 'signature' as const,
    oneOf: 'Key from here',
    title: `Key from here: ${name}`,
    words: 'key signature sharps flats',
    picture: keyPicture(fifths),
    isInForce: ({ score, ...at }: Editor) =>
      measureMetaAt(score, selectedSpan(at).first).key.fifths === fifths,
    // By its major key, with the letters a keyboard has for the signs.
    typed: `key ${name.split(' ')[0]?.replace('♭', 'b').replace('♯', '#')}`,
    edit: atMeasure((score, measure) =>
      setKey(score, measure, {
        fifths,
        mode: score.measures[measure]?.key.mode ?? 'major',
      }),
    ),
  })),
  ...TIMES.map(([beats, beatType]) => ({
    kind: 'signature' as const,
    button: 'measure' as const,
    group: 'signature' as const,
    oneOf: 'Time from here',
    title: `Time from here: ${beats}/${beatType}`,
    words: 'time signature meter metre beats',
    typed: `time ${beats}/${beatType}`,
    picture: timePicture(beats, beatType),
    isInForce: ({ score, ...at }: Editor) => {
      const { time } = measureMetaAt(score, selectedSpan(at).first)
      return time.beats === beats && time.beatType === beatType
    },
    edit: atMeasure((score, measure) =>
      setTime(score, measure, { beats, beatType }),
    ),
  })),
  ...CLEFS.map(([clef, name, typed, picture]) => ({
    kind: 'signature' as const,
    button: 'measure' as const,
    group: 'signature' as const,
    oneOf: 'Clef from here',
    id: `clef-${typed}`,
    title: `Clef from here: ${name}`,
    words: `octave ${clef.endsWith('8va') ? 'higher recorder' : 'lower'}`,
    typed: `clef ${typed}`,
    picture,
    isInForce: (editor: Editor) => clefHere(editor) === clef,
    edit: (editor: Editor) => setClefHere(editor, clef),
  })),
  {
    kind: 'signature',
    button: 'measure',
    group: 'speed',
    name: 'Tempo',
    title: 'Tempo here',
    typed: 'tempo',
    ask: 'Beats a minute, or a word such as Allegro.',
    picture: tempoPicture('…'),
    answers: tempoAnswers,
    answered: (editor) => tempoAt(editor, selectedSpan(editor).first),
    words: 'speed slower faster bpm metronome',
    unanswered: 'Remove the tempo here',
    edit: (editor, answer) =>
      setTempo(editor, answer, selectedSpan(editor).first),
  },
  ...CHANGES_OF_TEMPO.map(([words, name]): Command => ({
    kind: 'signature',
    button: 'measure',
    group: 'speed',
    name,
    title: `Tempo words here: ${words}`,
    words: 'speed slower faster ritardando accelerando slow down speed up back',
    typed: words.replace('.', ''),
    picture: wordsPicture(words),
    isInForce: (editor) => tempoWordsHere(editor) === words,
    edit: (editor) => toggleTempoWords(editor, words),
  })),
  {
    kind: 'signature',
    button: 'score',
    id: 'startingTempo',
    name: 'Tempo',
    title: 'Tempo at the start',
    typed: 'starting tempo',
    ask: 'Beats a minute, or a word such as Allegro.',
    answered: (editor) => tempoAt(editor, 0),
    words: 'speed slower faster bpm metronome',
    edit: setStartingTempo,
  },
]
