// Measures mode: whole measures are selected, on one staff or on every
// staff of the part. The signs its keys put on them are in `endings.ts`.

import {
  beatOf,
  durationTicks,
  holdMeasure,
  measureFullness,
  measureMetaAt,
  measureNumbers,
  measureTicks,
  partAt,
  shortenHold,
  staffMeasureAt,
  voiceTicks,
} from '@gakufu/core'
import {
  apply,
  hasEvent,
  here,
  refuse,
  selectedMeasures,
  selectedSpan,
  type Editor,
} from './editor.ts'
import { select } from './selection.ts'

// Enters the mode with the measure the selection is in selected on its
// staff.
export function enterMeasures(editor: Editor): Editor {
  const head = here(editor)
  if (!head) return editor
  return { ...select(editor, head), mode: { name: 'measures', staves: 'one' } }
}

// Selects every measure, on every staff of the part the selection is in, and
// goes to Measures mode.
export function selectAll(editor: Editor): Editor {
  const head = here(editor)
  if (!head) return editor
  const place = { part: head.part, staff: head.staff, voice: 0, event: 0 }
  const first = { ...place, measure: 0 }
  const last = { ...place, measure: editor.score.measures.length - 1 }
  if (!hasEvent(editor.score, first) || !hasEvent(editor.score, last)) {
    return editor
  }
  return {
    ...select(editor, last),
    selection: { anchor: first, head: last },
    mode: { name: 'measures', staves: 'part' },
  }
}

// Takes the selected measures on every staff of the part, and on one staff
// again when they are.
export function toggleStaves(editor: Editor): Editor {
  const { mode, selection, score } = editor
  if (mode.name !== 'measures' || !selection) return editor
  if (partAt(score, selection.head.part).staves.length === 1) {
    return refuse(editor, 'This part has one staff.')
  }
  const staves = mode.staves === 'one' ? 'part' : 'one'
  return { ...editor, mode: { name: 'measures', staves } }
}

// Holds the chord of the last selected measure for one measure more, or says
// why not.
export function holdLonger(editor: Editor): Editor {
  const { last } = selectedSpan(editor)
  const longer = holdMeasure(editor.score, last)
  return longer === editor.score
    ? refuse(
        editor,
        'Only a measure of one strummed chord, or one chord name over rests, ' +
          'is held longer.',
      )
    : apply(editor, () => longer)
}

// Holds it for one measure less. The measure that goes is the one after, or
// the selected one when that holds the chord before it.
export function holdShorter(editor: Editor): Editor {
  const { last } = selectedSpan(editor)
  const shorter = shortenHold(editor.score, last)
  return shorter === editor.score
    ? refuse(
        editor,
        'No chord is held here: neither this measure nor the next is the ' +
          'chord before it once more.',
      )
    : apply(editor, () => shorter)
}

// What the status line says of the mode: the selected measures by their
// numbers, as '4 of 8' or '4 to 6 of 8', and whether on both staves.
export function measuresDetail(editor: Editor): string {
  const numbers = measureNumbers(editor.score.measures)
  const name = (measure: number) =>
    numbers[measure] === 0 ? 'pickup' : String(numbers[measure])
  const selected = selectedSpan(editor)
  const first = name(selected.first)
  const last = name(selected.last)
  const span = first === last ? first : `${first} to ${last}`
  const staves = new Set(selectedMeasures(editor).map(({ staff }) => staff))
  return (
    `${span} of ${numbers.at(-1)}` + (staves.size > 1 ? ' · both staves' : '')
  )
}

// Measures by their numbers, as 'measure 4' or 'measures 1, 3 to 5, and 9'.
export function measureList(measures: number[], numbers: number[]): string {
  const runs: [number, number][] = []
  for (const measure of measures) {
    const run = runs.at(-1)
    if (run?.[1] === measure - 1) run[1] = measure
    else runs.push([measure, measure])
  }
  const names = runs.map(([first, last]) =>
    first === last
      ? `${numbers[first]}`
      : `${numbers[first]} to ${numbers[last]}`,
  )
  const listed = new Intl.ListFormat('en').format(names)
  if (listed === '0') return 'the pickup measure'
  return `${measures.length === 1 ? 'measure' : 'measures'} ${listed}`
}

// Why the measure the cursor is in has a bar over it on this staff: how much
// of its time signature its notes fill, as 'Measure 1 has 1 beat of 4', or
// nothing when they fill it.
export function lengthNotice(editor: Editor): string | undefined {
  const { score, mode, cursor, selection } = editor
  const at = mode.name === 'notes' ? cursor : selection?.head
  const fullness = at && measureFullness(score, at)
  if (!at || !fullness) return undefined
  const { time } = measureMetaAt(score, at.measure)
  // Too long is said of the longest voice, and too short of the first,
  // since a voice after it may end early.
  const lengths = staffMeasureAt(score, at).voices.map(voiceTicks)
  const ticks = fullness === 'over' ? Math.max(...lengths) : (lengths[0] ?? 0)
  const beat = durationTicks(beatOf(time))
  const beats = Math.round((ticks / beat) * 100) / 100
  const number = measureNumbers(score.measures)[at.measure]
  const measure = number === 0 ? 'The pickup' : `Measure ${number}`
  return (
    `${measure} has ${beats} ${beats === 1 ? 'beat' : 'beats'} ` +
    `of ${measureTicks(time) / beat}`
  )
}
