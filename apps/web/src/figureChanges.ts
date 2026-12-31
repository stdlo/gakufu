// The marks that say how the selected notes are struck, joined, or
// stopped: the sign of a spread chord, a tremolo's strokes, a glissando's
// line, and a breath mark or a caesura.

import {
  eventAt,
  glissandoEnd,
  isTremoloPair,
  setArpeggio,
  setBreak,
  setGlissando,
  setTremolo,
  setTremoloToNext,
  TREMOLO_STROKES,
  voiceAt,
  type Arpeggio,
  type Break,
  type Event,
  type EventRef,
  type Glissando,
  type TremoloStrokes,
} from '@gakufu/core'
import { apply, refuse, selected, type Editor } from './editor.ts'

function selectedNotes(editor: Editor): EventRef[] {
  return selected(editor).filter(
    (ref) => eventAt(editor.score, ref).notes.length > 0,
  )
}

// Whether something is so of every selected note, where any is selected.
function allAre(editor: Editor, is: (event: Event) => boolean): boolean {
  const refs = selectedNotes(editor)
  return refs.length > 0 && refs.every((ref) => is(eventAt(editor.score, ref)))
}

// Puts an arpeggio sign before the selected notes, in place of another, or
// takes it off when all of them have it.
export function arpeggio(editor: Editor, kind: Arpeggio): Editor {
  const refs = selectedNotes(editor)
  if (refs.length === 0) {
    return refuse(editor, 'An arpeggio sign goes before a chord.')
  }
  const allHave = isSpread(editor, kind)
  return apply(editor, (score) =>
    setArpeggio(score, refs, allHave ? undefined : kind),
  )
}

export function isSpread(editor: Editor, kind: Arpeggio): boolean {
  return allAre(editor, ({ arpeggio }) => arpeggio === kind)
}

// The strokes typed, none when nothing is, or undefined when what is typed
// is no count of strokes.
function strokesTyped(answer: string): TremoloStrokes | 'none' | undefined {
  const typed = answer.trim()
  if (typed === '') return 'none'
  return TREMOLO_STROKES.find((strokes) => String(strokes) === typed)
}

const NO_STROKES = 'A tremolo has 1, 2, or 3 strokes.'

// Puts the strokes typed through the stems of the selected notes. With
// nothing typed their tremolo goes.
export function tremolo(editor: Editor, answer: string): Editor {
  const refs = selectedNotes(editor)
  if (refs.length === 0) return refuse(editor, 'A tremolo goes on a note.')
  const strokes = strokesTyped(answer)
  if (strokes === undefined) return refuse(editor, NO_STROKES)
  return apply(editor, (score) =>
    setTremolo(score, refs, strokes === 'none' ? undefined : strokes),
  )
}

// The selected notes that a tremolo can run from to the note after: each
// with a note of its own length after it in its measure, a half, a quarter,
// or an eighth.
function pairStarts(editor: Editor): EventRef[] {
  return selectedNotes(editor).filter((ref) => {
    const { events } = voiceAt(editor.score, ref)
    const first = events[ref.event]
    return first && isTremoloPair(first, events[ref.event + 1])
  })
}

// Puts the strokes typed between the selected note and the note after it.
// With nothing typed the tremolo between them goes.
export function tremoloBetween(editor: Editor, answer: string): Editor {
  const strokes = strokesTyped(answer)
  if (strokes === undefined) return refuse(editor, NO_STROKES)
  if (strokes === 'none') {
    const refs = selectedNotes(editor)
    return apply(editor, (score) =>
      refs.reduce(
        (edited, ref) => setTremoloToNext(edited, ref, undefined),
        score,
      ),
    )
  }
  const [first] = pairStarts(editor)
  if (!first) {
    return refuse(
      editor,
      'A tremolo goes between two halves, quarters, or eighths.',
    )
  }
  return apply(editor, (score) => setTremoloToNext(score, first, strokes))
}

// The strokes of the selected note's tremolo, as they are typed.
export function tremoloTyped(
  editor: Editor,
  field: 'tremolo' | 'tremoloToNext',
): string {
  const [first] = selectedNotes(editor)
  const strokes = first && eventAt(editor.score, first)[field]
  return strokes === undefined ? '' : String(strokes)
}

// The selected notes that a glissando can lead on from.
function leadingOn(editor: Editor): EventRef[] {
  return selectedNotes(editor).filter((ref) => glissandoEnd(editor.score, ref))
}

export function isGliding(editor: Editor, kind: Glissando): boolean {
  const refs = leadingOn(editor)
  return (
    refs.length > 0 &&
    refs.every((ref) => eventAt(editor.score, ref).glissando === kind)
  )
}

// Draws a glissando from each selected note that has a note after it, in
// place of another, or takes it away when all of them have it.
export function glissando(editor: Editor, kind: Glissando): Editor {
  const refs = leadingOn(editor)
  if (refs.length === 0) {
    return refuse(editor, 'A glissando leads to the next note.')
  }
  const allHave = isGliding(editor, kind)
  return apply(editor, (score) =>
    refs.reduce(
      (edited, ref) => setGlissando(edited, ref, allHave ? undefined : kind),
      score,
    ),
  )
}

// Puts a breath mark or a caesura after the selected notes, in place of the
// other, or takes it off when all of them have it.
export function breakAfter(editor: Editor, kind: Break): Editor {
  const refs = selectedNotes(editor)
  if (refs.length === 0) {
    return refuse(editor, 'A breath mark or a caesura goes after a note.')
  }
  const allHave = hasBreakAfter(editor, kind)
  return apply(editor, (score) =>
    setBreak(score, refs, allHave ? undefined : kind),
  )
}

export function hasBreakAfter(editor: Editor, kind: Break): boolean {
  return allAre(editor, ({ breakAfter }) => breakAfter === kind)
}
