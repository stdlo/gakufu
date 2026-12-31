// The typed line: what is typed after `:` runs a command by the name the
// table of commands gives it, so the line is another way to the same commands
// and no list of its own.

import {
  answeredWith,
  choicesOf,
  isQuestion,
  withAnswers,
  type Choice,
  type Deed,
  type Question,
} from './choices.ts'
import { COMMANDS } from './commands.ts'
import type { Editor } from './editor.ts'
import { plain } from './finding.ts'
import { isOffered, whereOf } from './lookup.ts'
import { tryOut } from './tryOut.ts'

// What Enter would do with a line: the words that say it, and the command
// it runs with the answer that command asks for. With no command, the words
// say why it does nothing.
export type Line = {
  says: string
  run?: Deed
  // The command to offer beside why.
  offer?: string
}

const ASKS = 'Type a mark, a key, a tempo, or anything the app does.'

// Whether a line is this question, with an answer after it or with none yet.
function isAsked({ typed }: Choice, line: string): boolean {
  return line === typed || line.startsWith(`${typed} `)
}

// The question that a line is, and what is typed after its name.
function questionIn(
  text: string,
  choices: Choice[],
): { question: Question; answer: string } | undefined {
  const line = plain(text)
  const question = choices
    .filter(isQuestion)
    .filter((choice) => isAsked(choice, line))
    .toSorted((a, b) => b.typed.length - a.typed.length)[0]
  if (!question) return undefined
  const named = question.typed.split(' ').length
  const answer = text.trim().split(/\s+/).slice(named).join(' ')
  return { question, answer }
}

// What a line says in full, if it does: a command by its name, or one that
// asks with its answer.
function deedIn(
  text: string,
  choices: Choice[],
  editor: Editor,
): Deed | undefined {
  const line = plain(text)
  const where = whereOf(editor)
  const named = withAnswers(choices)
    .filter((choice): choice is Deed => !isQuestion(choice))
    .filter(({ typed }) => plain(typed) === line)
  const deed =
    named.find(({ command }) => isOffered(command, where)) ?? named[0]
  if (deed) return deed
  const { question, answer = '' } = questionIn(text, choices) ?? {}
  if (!question?.command) return undefined
  return answeredWith(question, question.command, answer)
}

function valuesOf({ typed, answers }: Question): string {
  return answers.map((one) => one.typed.slice(typed.length + 1)).join(', ')
}

// Reads a line typed where the editor is. Capitals, dots, and extra spaces make
// no difference.
export function readLine(text: string, editor: Editor): Line {
  if (plain(text) === '') return { says: ASKS }
  const choices = choicesOf(COMMANDS, editor)
  const run = deedIn(text, choices, editor)
  if (run) {
    const { says, isDone, offer } = tryOut(run, editor)
    return isDone ? { says, run } : { says, ...(offer && { offer }) }
  }
  const asked = questionIn(text, choices)
  if (asked) {
    const { question } = asked
    return {
      says: `After “${question.typed}” comes one of ${valuesOf(question)}.`,
    }
  }
  return { says: `Nothing is called “${text.trim()}”.` }
}
