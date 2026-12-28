// A take in the editor: where one goes, and the editor with one written.

import {
  cursorAt,
  writeLine,
  writeTake,
  writeTwoHands,
  type Take,
  type VoiceRef,
} from '@gakufu/core'
import { commit, refuse, type Editor } from './editor.ts'
import { attempt } from './entry.ts'

const DOES_NOT_FIT = "The take doesn't fit over what is written there."

// The measure a take is written from, and its staff and voice: the
// cursor's in note entry, and the selected note's otherwise.
export function takeStart(editor: Editor): VoiceRef {
  const { score, mode, cursor, selection } = editor
  const at =
    mode !== 'entry' && selection ? cursorAt(score, selection.head) : cursor
  const measure = Math.min(at.measure, score.measures.length - 1)
  return { part: at.part, staff: at.staff, measure, voice: at.voice }
}

// The editor with a take written from where it starts, as one change
// that undo takes back whole. A take of one line stays in its staff, and
// any other on a piano's two staves is split between them. A take the
// score refuses changes nothing.
export function withTake(
  editor: Editor,
  take: Take,
  isOneLine: boolean,
): Editor {
  const at = takeStart(editor)
  const staves = editor.score.parts[at.part]?.staves.length
  const write = staves === 2 ? writeTwoHands : writeTake
  const written = attempt(() =>
    (isOneLine ? writeLine : write)(editor.score, take, at),
  )
  return written ? commit(editor, written, {}) : refuse(editor, DOES_NOT_FIT)
}
