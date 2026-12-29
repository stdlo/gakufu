// The words written at the selected note, and the rehearsal mark over the
// first selected measure.

import {
  eventAt,
  LONGEST_TEXT,
  measureMetaAt,
  setMeasureMeta,
  setWords,
  type Side,
} from '@gakufu/core'
import { apply, refuse, selected, selectedSpan, type Editor } from './editor.ts'

// The words the first selected event has on a side, to be typed over.
export function wordsAt(editor: Editor, side: Side): string {
  const [first] = selected(editor)
  const event = first && eventAt(editor.score, first)
  const isOnSide = (event?.wordsBelow === true) === (side === 'below')
  return isOnSide ? (event?.words ?? '') : ''
}

// Writes what is typed at the first selected event, over the staff or under
// it, in place of any words it has. With nothing typed its words go.
export function words(editor: Editor, answer: string, side: Side): Editor {
  const [first] = selected(editor)
  if (!first) return refuse(editor, 'Words go at a note or a rest.')
  const typed = answer.trim()
  if (typed.length > LONGEST_TEXT.words) {
    return refuse(editor, 'Words at a note are one short line.')
  }
  if (typed === '' && eventAt(editor.score, first).words === undefined) {
    return refuse(editor, 'No words are at this note.')
  }
  return apply(editor, (score) => setWords(score, first, typed, side))
}

export function rehearsalAt(editor: Editor): string {
  const { first } = selectedSpan(editor)
  return measureMetaAt(editor.score, first).rehearsal ?? ''
}

// Puts what is typed over the start of the first selected measure as its
// rehearsal mark. With nothing typed the mark goes.
export function rehearsal(editor: Editor, answer: string): Editor {
  const { first } = selectedSpan(editor)
  const typed = answer.trim().replaceAll(/\s+/g, ' ')
  if (typed.length > LONGEST_TEXT.rehearsal) {
    return refuse(editor, 'A rehearsal mark is a letter, a number, or a name.')
  }
  if (typed === '' && rehearsalAt(editor) === '') {
    return refuse(editor, 'This measure has no rehearsal mark.')
  }
  return apply(editor, (score) =>
    setMeasureMeta(score, first, {
      rehearsal: typed === '' ? undefined : typed,
    }),
  )
}
