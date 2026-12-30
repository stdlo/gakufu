// The typed line: what is typed after `:` runs a command by the name the
// table of commands gives it to be typed by, so the line is another way
// to the same commands and no list of its own.

import type { Command } from './command.ts'
import { COMMANDS } from './commands.ts'
import type { Editor } from './editor.ts'

// What Enter would do with a line: the words that say it, and the command
// it runs with the answer that command asks for. With no command, the words
// say why it does nothing.
export type Line = {
  says: string
  run?: { command: Command; answer: string }
}

type Typed = Command & { typed: string }

const TYPED = COMMANDS.filter(
  (command): command is Typed => command.typed !== undefined,
)

// The first word of a typed name says its kind: 'key', 'time', 'tempo'.
function kindOf(typed: string): string {
  return typed.split(' ')[0] ?? typed
}

const KINDS = [...new Set(TYPED.map(({ typed }) => kindOf(typed)))]

// What is typed whole, as it is said: the marks, and “tab”.
const SAID = COMMANDS.filter(
  (command): command is Command & { said: string } =>
    command.said !== undefined,
)

// What the line names when it is asked what it takes. A mark that is typed
// with a value, as grace notes are with their letters, is one of the marks.
const NAMED = [
  ...new Set(
    TYPED.filter(({ kind }) => kind !== 'marks').map(({ typed }) =>
      kindOf(typed),
    ),
  ),
]

const TAKES = `Type ${NAMED.join(', ')}, or a mark.`

// What follows a kind's word in each typed name of that kind: 'G', '3/4'.
function valuesOf(kind: string): string[] {
  return TYPED.filter(({ typed }) => kindOf(typed) === kind).map(({ typed }) =>
    typed.slice(kind.length + 1),
  )
}

// What Enter would do with a command and its answer where the editor is,
// found by doing it to a copy: what the command refuses, the line refuses in
// the same words before Enter is pressed.
function trying(command: Command, answer: string, editor: Editor): Line {
  const tried = command.edit?.({ ...editor, notice: undefined }, answer)
  if (tried?.score === editor.score) {
    return { says: tried.notice ?? 'That is how it is already.' }
  }
  if (!command.ask) return { says: command.title, run: { command, answer } }
  const says = answer
    ? `${command.title}: ${answer}`
    : (command.unanswered ?? command.title)
  return { says, run: { command, answer } }
}

// Reads a line typed where the editor is. Capitals and extra spaces make no
// difference.
export function readLine(text: string, editor: Editor): Line {
  const words = text.trim().split(/\s+/)
  const typed = words.join(' ').toLowerCase()
  const [kind = ''] = typed.split(' ')
  if (typed === '') return { says: TAKES }
  // "D.S. al Coda" is typed with its dots or without.
  const whole = typed.replaceAll('.', '')
  const said = SAID.find((one) => one.said.toLowerCase() === whole)
  if (said) return trying(said, '', editor)
  const command = TYPED.find((one) =>
    one.ask ? one.typed === kind : one.typed.toLowerCase() === typed,
  )
  if (command) {
    const answer = command.ask ? words.slice(1).join(' ') : ''
    return trying(command, answer, editor)
  }
  if (KINDS.includes(kind)) {
    return {
      says: `After “${kind}” comes one of ${valuesOf(kind).join(', ')}.`,
    }
  }
  return { says: `${TAKES} “${kind}” is none of these.` }
}
