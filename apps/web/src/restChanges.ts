import {
  deleteRests,
  halveNotes,
  holdNotes,
  joinVoices,
  measureNumbers,
  type EventRef,
  type MarkName,
  type MarksRemoved,
  type MeasureRef,
  type RestKept,
  type VoicesApart,
} from '@gakufu/core'
import {
  commitInPlace,
  refuse,
  selected,
  selectedMeasures,
  type Editor,
} from './editor.ts'
import { listed } from './lookup.ts'

// Why a rest that Delete was pressed on is still there, when none went.
const REST_STAYS: Record<RestKept['why'], string> = {
  'starts its measure':
    'Type a note over this rest in Notes to replace it: no note comes ' +
    'before it in its measure to hold through it.',
  'alone in its measure':
    'Use “Delete the selected measures” to take the measure out: its ' +
    'rests are all it has.',
  'in a tuplet': 'This rest stays: the notes of a tuplet keep their lengths.',
}

// What Delete says on rests of a second voice that are not printed as it
// is, where it has nothing to take out.
const NOT_PRINTED =
  'Type a rest over this rest in Notes to print it again: it is not ' +
  'printed now.'

// The same of a rest that stayed while others went.
const WHY_KEPT: Record<RestKept['why'], string> = {
  'starts its measure':
    'no note comes before it in its measure to hold through it',
  'alone in its measure': 'its measure has nothing else',
  'in a tuplet': 'the notes of a tuplet keep their lengths',
}

// Each kind of mark as it is said of one and of several.
const MARK_WORDS: [MarkName, string, string][] = [
  ['tie', 'tie', 'ties'],
  ['slur', 'slur', 'slurs'],
  ['hairpin', 'hairpin', 'hairpins'],
  ['pedal', 'pedal mark', 'pedal marks'],
  ['fermata', 'fermata', 'fermatas'],
  ['dynamic', 'dynamic', 'dynamics'],
  ['chord symbol', 'chord symbol', 'chord symbols'],
  ['lyric', 'syllable', 'syllables'],
]

// What an edit took away besides what it was asked to, in a sentence, or
// nothing when it took nothing.
function removedNotice(removed: MarksRemoved): string | undefined {
  const counted = MARK_WORDS.flatMap(([name, one, several]) => {
    const count = removed[name]
    if (count === undefined) return []
    return [`${count} ${count === 1 ? one : several}`]
  })
  return counted.length > 0
    ? `Removed with them: ${listed('and', counted)}.`
    : undefined
}

// The editor after an edit, saying what there is to say of it.
function saying(editor: Editor, ...notices: (string | undefined)[]): Editor {
  const said = notices.filter((notice) => notice !== undefined)
  return said.length > 0 ? { ...editor, notice: said.join(' ') } : editor
}

// Deletes the selected rests: one of the first voice goes into the note
// before it, one of a second voice is no longer printed, and a voice left
// with nothing but rests is gone.
export function removeRests(editor: Editor, refs: EventRef[]): Editor {
  const { score, kept, removed } = deleteRests(editor.score, refs)
  const [first] = kept
  if (score === editor.score) {
    return refuse(editor, first ? REST_STAYS[first.why] : NOT_PRINTED)
  }
  // Several may stay for different reasons, so the first one's is given
  // as its own.
  const stays =
    first &&
    (kept.length === 1
      ? `1 rest stays: ${WHY_KEPT[first.why]}.`
      : `${kept.length} rests stay, the first because ${WHY_KEPT[first.why]}.`)
  return saying(commitInPlace(editor, score), stays, removedNotice(removed))
}

// Makes each selected note last through the rests after it in its measure.
export function holdThrough(editor: Editor): Editor {
  const { score, held, removed } = holdNotes(editor.score, selected(editor))
  return held === 0
    ? refuse(editor, 'No selected note has a rest after it in its measure.')
    : saying(commitInPlace(editor, score), removedNotice(removed))
}

// Cuts each selected note to half its length, with a rest after it.
export function halve(editor: Editor): Editor {
  const { score, halved } = halveNotes(editor.score, selected(editor))
  return halved === 0
    ? refuse(
        editor,
        'Select a note with no dot, no tie to the next note, and no tuplet ' +
          'to cut it in half.',
      )
    : commitInPlace(editor, score)
}

// The measures of a staff the selection is in: the selected measures, or
// those its notes are in.
function measuresOfSelection(editor: Editor): MeasureRef[] {
  if (editor.mode.name === 'measures') return selectedMeasures(editor)
  const measures = new Map(
    selected(editor).map(({ part, staff, measure }) => [
      `${part}:${staff}:${measure}`,
      { part, staff, measure },
    ]),
  )
  return [...measures.values()]
}

// Why a measure keeps its voices when one voice was asked for.
const VOICES_STAY: Record<VoicesApart['why'], string> = {
  'sound together': 'notes of both sound together there',
  'in a tuplet': 'no rests fit between the notes of its tuplets',
}

// The measures that kept their voices, named with the reason of the first.
function apartNotice(editor: Editor, apart: VoicesApart[]): string | undefined {
  const [first] = apart
  if (!first) return undefined
  const numbers = measureNumbers(editor.score.measures)
  const measures = [...new Set(apart.map(({ measure }) => measure))]
  const names = measures.map((measure) =>
    numbers[measure] === 0 ? 'the pickup' : `measure ${numbers[measure]}`,
  )
  const subject = listed('and', names)
  const keep = names.length === 1 ? 'keeps' : 'keep'
  return (
    `${subject.charAt(0).toUpperCase()}${subject.slice(1)} ${keep} two ` +
    `voices: ${VOICES_STAY[first.why]}.`
  )
}

// Makes one voice of the voices in the measures the selection is in. A
// measure where notes of two voices sound together keeps both, and is
// named.
export function oneVoice(editor: Editor): Editor {
  const result = joinVoices(editor.score, measuresOfSelection(editor))
  const apart = apartNotice(editor, result.apart)
  if (result.joined === 0) {
    return refuse(editor, apart ?? 'The staff has one voice here already.')
  }
  return saying(
    commitInPlace(editor, result.score),
    apart,
    removedNotice(result.removed),
  )
}
