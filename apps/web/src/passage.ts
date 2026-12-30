// The passage that repeats while the score plays: what is chosen for it, and
// how its ends are moved, by growing the selection or by themselves.

import {
  eventStarts,
  passageBetween,
  passageWithin,
  staffMeasureAt,
  wholeMeasures,
  type Passage,
} from '@gakufu/core'
import {
  eventAtTick,
  here,
  sameEvent,
  selectedSpan,
  type Editor,
  type ModeName,
} from './editor.ts'
import { isReading } from './modes.ts'
import { select } from './selection.ts'
import { selectedRange } from './verseText.ts'

export type PassageEnd = 'start' | 'end'

// The modes in which the passage is selected too, so that the keys that grow
// a selection go on from its ends. The others keep their one note, which the
// next letter, finger, or word is for.
const SELECTED_IN: ModeName[] = ['view', 'normal', 'measures']

// Whether more than one note is selected, or whole measures are.
function isRunSelected(editor: Editor): boolean {
  return editor.mode.name === 'measures' || selectedRange(editor) !== undefined
}

function passageOfSelection(editor: Editor): Passage | undefined {
  const { score, mode, selection } = editor
  if (!selection) return undefined
  if (mode.name === 'measures') {
    const { first, last } = selectedSpan(editor)
    return wholeMeasures(first, last)
  }
  const { from, to } = selectedRange(editor) ?? {
    from: selection.head,
    to: selection.head,
  }
  return passageBetween(score, from, to)
}

// The editor with the notes of its passage selected, in the voice the
// selection is in, or in the first voice where that has no notes at both
// ends. `moving` is the end that moves when the selection grows. While reading
// nothing is selected, since no selection is shown.
function withPassageSelected(editor: Editor, moving: PassageEnd): Editor {
  const { score, mode, passage } = editor
  const at = here(editor)
  if (!passage || !at || isReading(editor)) return editor
  if (!SELECTED_IN.includes(mode.name)) return editor
  const { first, from, last, to } = passage
  for (const voice of [at.voice, 0]) {
    const opening = eventAtTick(score, {
      ...at,
      voice,
      measure: first,
      tick: from,
    })
    const closing = eventAtTick(score, {
      ...at,
      voice,
      measure: last,
      tick: to === 'end' ? Infinity : to - 1,
    })
    if (opening?.voice !== voice || closing?.voice !== voice) continue
    const [anchor, head] =
      moving === 'end' ? [opening, closing] : [closing, opening]
    return select(
      { ...editor, selection: { anchor, head: anchor } },
      head,
      true,
    )
  }
  return editor
}

// Starts repeating what is selected, or the measure of the one note that is.
export function startRepeating(editor: Editor): Editor {
  const passage = isRunSelected(editor) ? passageOfSelection(editor) : undefined
  if (passage) return { ...editor, passage }
  const { first } = selectedSpan(editor)
  return withPassageSelected(
    { ...editor, passage: wholeMeasures(first, first) },
    'end',
  )
}

export function endRepeating(editor: Editor): Editor {
  return editor.passage ? { ...editor, passage: undefined } : editor
}

// Whether a change took the selection on, or back, from where it was begun. A
// plain move and a press on another note begin a new one.
function isGrown(before: Editor, now: Editor): boolean {
  const from = before.selection
  const to = now.selection
  return (
    from !== undefined &&
    from.anchor === to?.anchor &&
    !sameEvent(from.head, to.head)
  )
}

// The editor after a change, with the passage it repeats kept to the measures
// its score has, and moved to what is selected when the selection grows or is
// drawn afresh over several notes. One note selected alone leaves the passage
// as it is, so that the score can be read and changed while it repeats.
export function withPassageKept(before: Editor, now: Editor): Editor {
  const { passage, score, selection, mode } = now
  if (!passage || passage !== before.passage) return now
  if (score !== before.score) {
    return { ...now, passage: passageWithin(score, passage) }
  }
  if (selection === before.selection && mode === before.mode) return now
  const isSeveral =
    selection !== undefined && !sameEvent(selection.anchor, selection.head)
  if (!isSeveral && !isGrown(before, now)) return now
  return { ...now, passage: passageOfSelection(now) }
}

function isForward({ first, from, last, to }: Passage): boolean {
  return first < last || (first === last && (to === 'end' || from < to))
}

// What the passage can be with one of its ends drawn into a measure: to where
// a note of the voice that is selected starts, or for its end where one is
// over, and in Measures only to the barline. An end is not drawn past the
// other.
export function passagesDrawnTo(
  editor: Editor,
  measure: number,
  end: PassageEnd,
): Passage[] {
  const { score, mode, passage } = editor
  if (!passage) return []
  const at = here(editor)
  const voice = at && staffMeasureAt(score, { ...at, measure }).voices[at.voice]
  const isWhole = mode.name === 'measures' || !voice
  const inside = isWhole ? [] : eventStarts(voice).slice(1, -1)
  const passages: Passage[] =
    end === 'start'
      ? [0, ...inside].map((from) => ({ ...passage, first: measure, from }))
      : [...inside, 'end' as const].map((to) => ({
          ...passage,
          last: measure,
          to,
        }))
  return passages.filter(isForward)
}

// Changes the passage to one with an end moved, and selects its notes. A
// finger that has not reached another note yet changes nothing.
export function changePassage(
  editor: Editor,
  passage: Passage,
  moved: PassageEnd,
): Editor {
  const { first, from, last, to } = passage
  const now = editor.passage
  const isSame =
    now?.first === first &&
    now.from === from &&
    now.last === last &&
    now.to === to
  if (isSame) return editor
  return withPassageSelected({ ...editor, passage }, moved)
}
