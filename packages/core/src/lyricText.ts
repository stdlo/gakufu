// The text of words sung under one note.

import type { Lyric } from './model.ts'

export type LyricText = Pick<Lyric, 'text' | 'hyphenAfter'>

// Words with more sung after them under the same note, a cut word joined by
// its hyphen.
export function joinLyrics(before: LyricText, after: LyricText): LyricText {
  const joint = before.hyphenAfter ? '-' : ' '
  const text = before.text + joint + after.text
  return after.hyphenAfter ? { text, hyphenAfter: true } : { text }
}
