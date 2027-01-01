import {
  deleteRests,
  halveNotes,
  holdNotes,
  joinVoices,
  MARK_NAMES,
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
import { measureList } from './measures.ts'
import type { Told } from './pointer.ts'

// Why a rest that Delete was pressed on is still there, when none went.
const REST_STAYS: Record<RestKept['why'], Told | string> = {
  'starts its measure': {
    keys: 'No note before it to hold. Type a note over it in Notes.',
    touch: 'No note before it to hold. “Piano keys” writes over it.',
  },
  'alone in its measure': 'The measure has only rests. Delete the measure.',
  'in a tuplet': 'This rest stays: it is in a tuplet.',
  'beside a voice that goes on': 'This rest stays: the second voice goes on.',
}

// The same of a rest that stayed while others went.
const WHY_KEPT: Record<RestKept['why'], string> = {
  'starts its measure': 'no note comes before it to hold',
  'alone in its measure': 'its measure has nothing else',
  'in a tuplet': 'it is in a tuplet',
  'beside a voice that goes on': 'the second voice goes on',
}

// Each kind of mark as it is said of one and of several.
const MARK_WORDS: Record<MarkName, [string, string]> = {
  tie: ['tie', 'ties'],
  slur: ['slur', 'slurs'],
  hairpin: ['hairpin', 'hairpins'],
  pedal: ['pedal mark', 'pedal marks'],
  fermata: ['fermata', 'fermatas'],
  dynamic: ['dynamic', 'dynamics'],
  'chord symbol': ['chord symbol', 'chord symbols'],
  words: ['text', 'texts'],
  lyric: ['syllable', 'syllables'],
  tremolo: ['tremolo', 'tremolos'],
  glissando: ['glissando', 'glissandos'],
}

// The marks of an edit that it took away, in words, or nothing when it took
// none.
function marksInWords(removed: MarksRemoved): string | undefined {
  const counted = MARK_NAMES.flatMap((name) => {
    const count = removed[name]
    if (count === undefined) return []
    const [one, several] = MARK_WORDS[name]
    return [`${count} ${count === 1 ? one : several}`]
  })
  return counted.length > 0 ? listed('and', counted) : undefined
}

// What an edit took away besides what it was asked to, in a sentence.
export function removedNotice(removed: MarksRemoved): string | undefined {
  const marks = marksInWords(removed)
  return marks && `Removed with them: ${marks}.`
}

// What is written over and has no place on what is there then, in a sentence.
export function replacesNotice(removed: MarksRemoved): string | undefined {
  const marks = marksInWords(removed)
  return marks && `Replaces ${marks}.`
}

// The editor after an edit that wrote over what was there, if it was made,
// saying what it replaced.
export function sayingReplaced(
  before: Editor,
  after: Editor,
  removed: MarksRemoved,
): Editor {
  const marks = marksInWords(removed)
  if (!marks || after.score === before.score) return after
  return saying(after, after.notice, `Replaced ${marks}.`)
}

// The editor after an edit, saying what there is to say of it.
export function saying(
  editor: Editor,
  ...notices: (string | undefined)[]
): Editor {
  const said = notices.filter((notice) => notice !== undefined)
  return said.length > 0 ? { ...editor, notice: said.join(' ') } : editor
}

// Deletes the selected rests: one of the first voice goes into the note
// before it, one of a second voice is no longer printed, and a voice left
// with nothing but rests is gone.
export function removeRests(editor: Editor, refs: EventRef[]): Editor {
  const { score, held, unprinted, kept, removed } = deleteRests(
    editor.score,
    refs,
  )
  const [first] = kept
  if (first && score === editor.score) {
    return refuse(editor, REST_STAYS[first.why])
  }
  // Several may stay for different reasons, so the first one's is given
  // as its own.
  const stays =
    first &&
    (kept.length === 1
      ? `1 rest stays: ${WHY_KEPT[first.why]}.`
      : `${kept.length} rests stay, the first because ${WHY_KEPT[first.why]}.`)
  const changed = commitInPlace(editor, score)
  return saying(
    {
      ...changed,
      selection: changed.selection && { ...changed.selection, landed: 'rest' },
    },
    heldNotice(held),
    unprintedNotice(unprinted),
    stays,
    removedNotice(removed),
  )
}

function heldNotice(count: number): string | undefined {
  if (count === 0) return undefined
  return count === 1
    ? 'The note lasts through the rest now.'
    : `The notes last through ${count} rests now.`
}

function unprintedNotice(count: number): string | undefined {
  if (count === 0) return undefined
  return count === 1
    ? 'The rest is no longer printed.'
    : `${count} rests are no longer printed.`
}

// Makes each selected note last through the rests after it in its measure.
export function holdThrough(editor: Editor): Editor {
  const { score, held, removed } = holdNotes(editor.score, selected(editor))
  return held === 0
    ? refuse(editor, 'No rest follows a selected note.')
    : saying(commitInPlace(editor, score), removedNotice(removed))
}

// Cuts each selected note to half its length, with a rest after it.
export function halve(editor: Editor): Editor {
  const { score, halved, removed } = halveNotes(editor.score, selected(editor))
  return halved === 0
    ? refuse(editor, 'Halving needs a note with no dot, tie, or tuplet.')
    : saying(commitInPlace(editor, score), removedNotice(removed))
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
  'sound together': 'both sound together',
  'in a tuplet': 'a tuplet doesn’t fit one line',
  'marked rest': 'a rest’s mark needs its voice',
  'goes on': 'the second voice goes on',
}

// The measures of a list, each once and in order, by their numbers.
function named(editor: Editor, refs: MeasureRef[]): string {
  const measures = new Set(refs.map(({ measure }) => measure))
  return measureList(
    [...measures].toSorted((a, b) => a - b),
    measureNumbers(editor.score.measures),
  )
}

// The measures that kept their voices, in a sentence for each reason.
function apartNotices(editor: Editor, apart: VoicesApart[]): string[] {
  const reasons = Map.groupBy(apart, ({ why }) => why)
  return [...reasons].map(([why, refs]) => {
    const names = named(editor, refs)
    const keep = new Set(refs.map(({ measure }) => measure)).size === 1
    return (
      `${names.charAt(0).toUpperCase()}${names.slice(1)} ` +
      `${keep ? 'keeps' : 'keep'} two voices: ${VOICES_STAY[why]}.`
    )
  })
}

// Makes one voice of the voices in the measures the selection is in. A
// measure that needs both keeps both, and is named.
export function oneVoice(editor: Editor): Editor {
  const { score, joined, apart, removed } = joinVoices(
    editor.score,
    measuresOfSelection(editor),
  )
  const notices = apartNotices(editor, apart)
  if (joined.length === 0) {
    return refuse(
      editor,
      notices.join(' ') || 'The staff has one voice here already.',
    )
  }
  return saying(
    commitInPlace(editor, score),
    `One voice now in ${named(editor, joined)}.`,
    ...notices,
    removedNotice(removed),
  )
}
