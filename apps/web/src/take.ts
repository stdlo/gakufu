// Where a take goes in the editor's score.

import { cursorAt, type VoiceRef } from '@gakufu/core'
import { selectedSpan, type Editor } from './editor.ts'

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
