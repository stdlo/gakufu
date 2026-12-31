// The passage that repeats while the score plays: what is chosen for it, and
// how its ends are moved, by growing the selection or by themselves.

import {
  eventStarts,
  passageAfter,
  passageBetween,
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
} from './editor.ts'
import { isReading } from './modes.ts'
import { select } from './selection.ts'
import { selectedRange } from './verseText.ts'

export type PassageEnd = 'start' | 'end'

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
// ends, so that the keys that grow a selection go on from the passage's ends.
// `moving` is the end that moves then. It is so while viewing alone: while
// editing, what is selected is what the next key changes, and while reading no
// selection is shown.
function withPassageSelected(editor: Editor, moving: PassageEnd): Editor {
  const { score, mode, passage } = editor
  const at = here(editor)
  if (!passage || !at || mode.name !== 'view' || isReading(editor)) {
    return editor
  }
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
  const started = withPassageSelected(
    { ...editor, passage: wholeMeasures(first, first) },
    'end',
  )
  return started.selection === editor.selection
    ? started
    : { ...started, repeatedFrom: editor.selection }
}

// The editor with the one note selected again that repeating began from, where
// that selected the rest of its measure.
export function withNoteSelected(editor: Editor): Editor {
  const { repeatedFrom, selection } = editor
  return {
    ...editor,
    selection: repeatedFrom ?? selection,
    repeatedFrom: undefined,
  }
}

export function endRepeating(editor: Editor): Editor {
  if (!editor.passage) return editor
  return {
    ...withNoteSelected(editor),
    passage: undefined,
    cutPassages: undefined,
  }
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

function isSamePassage(a: Passage, b: Passage): boolean {
  return (
    a.first === b.first &&
    a.from === b.from &&
    a.last === b.last &&
    a.to === b.to
  )
}

// The editor after an edit of its score, or an edit undone, with the passage
// on the music it was on. Undoing an edit that took measures out brings back
// what repeated before it, unless the passage was changed since.
function withPassageFollowed(
  before: Editor,
  now: Editor,
  passage: Passage,
): Editor {
  const { score, cutPassages = [] } = now
  const cut = cutPassages.findLast((one) => one.score === score)
  if (cut && isSamePassage(cut.left, passage)) {
    return { ...now, passage: cut.passage }
  }
  const left = passageAfter(score, before.score, passage)
  if (score.measures.length >= before.score.measures.length) {
    return { ...now, passage: left }
  }
  return {
    ...now,
    passage: left,
    cutPassages: [...cutPassages, { score: before.score, passage, left }],
  }
}

// The editor after a change, with the passage it repeats kept to its music,
// and moved to what is selected when the selection grows or is drawn afresh
// over several notes. One note selected alone leaves the passage as it is, so
// that the score can be read and changed while it repeats, and so does a
// change of mode.
export function withPassageKept(before: Editor, now: Editor): Editor {
  const { passage, score, selection, mode } = now
  if (!passage || passage !== before.passage) return now
  if (score !== before.score) return withPassageFollowed(before, now, passage)
  if (selection === before.selection) {
    const startsEditing = before.mode.name === 'view' && mode.name !== 'view'
    return startsEditing ? withNoteSelected(now) : now
  }
  const isSeveral =
    selection !== undefined && !sameEvent(selection.anchor, selection.head)
  const grew = isGrown(before, now)
  // What is selected anew is chosen for itself.
  const kept = grew ? now : { ...now, repeatedFrom: undefined }
  return isSeveral || grew
    ? { ...kept, passage: passageOfSelection(now) }
    : kept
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
  if (editor.passage && isSamePassage(editor.passage, passage)) return editor
  return withPassageSelected({ ...editor, passage }, moved)
}
