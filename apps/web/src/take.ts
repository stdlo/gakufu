// A take in the editor: where one goes, and the editor with one written.

import {
  cursorAt,
  writeLine,
  writeTake,
  writeTwoHands,
  type Take,
  type VoiceRef,
} from '@gakufu/core'
import { commit, refuse, selectedSpan, type Editor } from './editor.ts'
import { attempt } from './entry.ts'

const DOES_NOT_FIT = 'The take doesn’t fit over what is written there.'

// The measure a take is written from, and its staff and voice: the
// cursor's in Notes mode, and otherwise the first of those selected.
export function takeStart(editor: Editor): VoiceRef {
  const { score, mode, cursor, selection } = editor
  const at =
    mode.name !== 'notes' && selection
      ? cursorAt(score, selection.head)
      : cursor
  const from = at === cursor ? cursor.measure : selectedSpan(editor).first
  const measure = Math.min(from, score.measures.length - 1)
  return { part: at.part, staff: at.staff, measure, voice: at.voice }
}

// What a take is of: one line with no chords, whatever is played on the
// one staff, or both hands of a piano, split between its two staves.
export type TakeOf = 'line' | 'staff' | 'hands'

// The editor with a take written from where it starts, as one change
// that undo takes back whole. A take the score refuses changes nothing.
export function withTake(editor: Editor, take: Take, takeOf: TakeOf): Editor {
  const at = takeStart(editor)
  const write = { line: writeLine, staff: writeTake, hands: writeTwoHands }
  const written = attempt(() => write[takeOf](editor.score, take, at))
  return written ? commit(editor, written, {}) : refuse(editor, DOES_NOT_FIT)
}
