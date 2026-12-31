// Where the lines of a score break: for the whole of it, and at a measure.

import {
  lineBreaksOf,
  MOST_ON_LINE,
  printedLines,
  setLineBreaks,
  toggleLineStart,
  type LineBreaks,
} from '@gakufu/core'
import type { Command } from './command.ts'
import { LINE_BREAK_PICTURE } from './pictures.ts'
import { apply, display, refuse, selectedSpan, type Editor } from './editor.ts'

// Each way to break the lines, its name, and the word it is typed by.
const WAYS: [LineBreaks, string, string][] = [
  ['printed', 'as printed', 'printed'],
  ['fit', 'as many as fit', 'fit'],
  ...Array.from({ length: MOST_ON_LINE }, (_, index): (typeof WAYS)[number] => {
    const count = index + 1
    const name = count === 1 ? 'measure' : `${count} measures`
    return [count, `every ${name}`, String(count)]
  }),
]

function chooseLineBreaks(editor: Editor, breaks: LineBreaks): Editor {
  if (breaks === lineBreaksOf(editor.score)) {
    return refuse(editor, 'That is how it is already.')
  }
  if (breaks === 'printed' && printedLines(editor.score).length === 0) {
    return refuse(editor, 'This score has no line breaks of its own.')
  }
  return display(editor, (score) => setLineBreaks(score, breaks))
}

// A line is started where the selection starts, or no longer.
function toggleBreakHere(editor: Editor): Editor {
  const { first } = selectedSpan(editor)
  if (first === 0) return refuse(editor, 'The first measure starts a line.')
  const toggled = apply(editor, (score) => toggleLineStart(score, first))
  const { lines } = editor.score
  return lines === undefined || printedLines(editor.score).length === 0
    ? toggled
    : { ...toggled, notice: 'The lines break as printed again.' }
}

export const LINE_COMMANDS: Command[] = [
  ...WAYS.map(([breaks, name, typed]): Command => ({
    kind: 'score',
    button: 'score',
    in: 'any',
    id: `lines-${breaks}`,
    oneOf: 'Line breaks',
    title: `Line breaks: ${name}`,
    words: 'measures bars to a line systems layout original page',
    typed: `lines ${typed}`,
    isInForce: ({ score }) => lineBreaksOf(score) === breaks,
    edit: (editor) => chooseLineBreaks(editor, breaks),
  })),
  {
    kind: 'measures',
    button: 'measure',
    group: 'measures',
    isRare: true,
    picture: LINE_BREAK_PICTURE,
    name: 'New line here',
    title: 'Line break here',
    words: 'system new start add remove layout',
    typed: 'break',
    isInForce: (editor) =>
      editor.score.measures[selectedSpan(editor).first]?.starts === 'line',
    edit: toggleBreakHere,
  },
]
