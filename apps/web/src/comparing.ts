// Going through the measures of a score beside its original page, and ticking
// each as compared with it. A tick is a person's word that the measure is as the
// page has it. It is no edit, so it is made while viewing, and undo leaves it be.

import {
  comparedCount,
  isCompared,
  setCompared,
  type Score,
} from '@gakufu/core'
import { TRUE_COPY } from './comparedWords.ts'
import {
  byApp,
  measuresCompared,
  NORMAL,
  refuse,
  selectedSpan,
  VIEW,
  withSelection,
  type Editor,
} from './editor.ts'
import { settle } from './issueActions.ts'
import { issuesOf } from './issues.ts'
import { goToMeasure, select } from './selection.ts'

// How far comparing a score has come: '12 of 40 compared'.
export function comparedInWords(score: Score): string {
  const count = comparedCount(score)
  const of = score.measures.length
  return count === of ? TRUE_COPY : `${count} of ${of} compared`
}

// The first measure that is not ticked from a place on, round from the end to
// the start, or nothing where every one is.
function nextToCompare(score: Score, from: number): number | undefined {
  const left = score.measures.flatMap((_, measure) =>
    isCompared(score, measure) ? [] : [measure],
  )
  return left.find((measure) => measure >= from) ?? left[0]
}

// The editor at a measure, viewing, on the staff it was on.
function goneTo(editor: Editor, measure: number): Editor {
  const { part, staff } = editor.selection?.head ?? editor.cursor
  const viewing = { ...editor, mode: VIEW }
  return select(viewing, { part, staff, measure, voice: 0, event: 0 })
}

// Compares the measures from one to another, whichever of them is the first.
export function compareSpan(editor: Editor, from: number, to: number): Editor {
  return goToMeasure(goneTo(editor, from), to, true)
}

// Has a score offered to be compared, or no longer. One that is being compared
// goes on.
export function offerComparing(editor: Editor, isOffered: boolean): Editor {
  const comparing = isOffered ? (editor.comparing ?? 'off') : undefined
  return editor.comparing === comparing ? editor : { ...editor, comparing }
}

// Begins at the first measure that is not ticked, from what is selected on.
export function startComparing(editor: Editor): Editor {
  const { first } = selectedSpan(editor)
  const next = nextToCompare(editor.score, first) ?? first
  return { ...byApp(goneTo(editor, next)), comparing: 'on' }
}

export function endComparing(editor: Editor): Editor {
  return editor.comparing === 'on' ? { ...editor, comparing: 'off' } : editor
}

const ALL_COMPARED = 'Every measure is compared.'

// Ticks the measures that are compared, settles what was in doubt in those alone,
// and goes on to the next that is not ticked. One that is ticked stays so, so that
// a press too many takes nothing back.
export function tickCompared(editor: Editor): Editor {
  const { first, last } = selectedSpan(editor)
  const settled = issuesOf(editor.score)
    .filter((issue) => first <= issue.first && issue.last <= last)
    .reduce(settle, { ...editor, mode: NORMAL })
  const score = setCompared(settled.score, measuresCompared(settled), true)
  const ticked = { ...withSelection(settled), mode: VIEW, score }
  const next = nextToCompare(score, last + 1)
  return next === undefined
    ? refuse(ticked, ALL_COMPARED)
    : byApp(goneTo(ticked, next))
}

export function untickCompared(editor: Editor): Editor {
  const { score } = editor
  const measures = measuresCompared(editor)
  if (!measures.some((measure) => isCompared(score, measure))) {
    return refuse(editor, 'There is no tick here.')
  }
  return { ...editor, score: setCompared(score, measures, false) }
}

// Goes to the measure after those that are compared, or before them, ticked or
// not.
export function stepCompared(editor: Editor, by: 1 | -1): Editor {
  const { first, last } = selectedSpan(editor)
  const measure = by === 1 ? last + 1 : first - 1
  if (measure < 0) return refuse(editor, 'This is the first measure.')
  return measure < editor.score.measures.length
    ? goneTo(editor, measure)
    : refuse(editor, 'This is the last measure.')
}
