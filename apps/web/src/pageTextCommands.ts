// The text over a score's music and under it, as a book has it with an
// exercise.

import { LONGEST_TEXT, setScoreText, type Side } from '@gakufu/core'
import type { Command } from './command.ts'
import { apply, refuse, type Editor } from './editor.ts'

function writeText(editor: Editor, side: Side, answer: string): Editor {
  if (answer.trim().length > LONGEST_TEXT.scoreText) {
    const most = LONGEST_TEXT.scoreText.toLocaleString('en')
    return refuse(editor, `Text too long. At most ${most} characters.`)
  }
  const written = setScoreText(editor.score, side, answer)
  return written === editor.score
    ? refuse(editor, 'That is how it is already.')
    : apply(editor, () => written)
}

export const PAGE_TEXT_COMMANDS = (['above', 'below'] as const).map(
  (side): Command => ({
    kind: 'score',
    button: 'score',
    title: `Text ${side} the music`,
    typed: side,
    ask: `Text ${side} the music (empty removes it)`,
    isLong: true,
    answered: ({ score }) =>
      (side === 'above' ? score.textAbove : score.textBelow) ?? '',
    unanswered: `Remove the text ${side}`,
    words: 'paragraph words notes instructions description remarks page',
    edit: (editor, answer) => writeText(editor, side, answer),
  }),
)
