// The Find line: what is typed on it runs a command by the name the table of
// commands gives it, so the line is another way to the same commands and no
// list of its own. It offers what else the words so far may mean.

import {
  answeredWith,
  choicesFound,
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
import { isOffered, isThere, whereOf, type Where } from './lookup.ts'
import { tryOut } from './tryOut.ts'
import { usedFirst } from './used.ts'

// What Enter would do with a line: the words that say it, and the command
// it runs with the answer that command asks for. With no command, the words
// say why it does nothing.
export type Line = {
  says: string
  run?: Deed
  // The command to offer beside why.
  offer?: string
}

const ASKS = 'A mark, a key, a tempo, or anything else.'

// What an empty line offers after what was used: one of each sort, to show
// what the line takes, before everything else there is.
const TO_START_WITH = [
  'staccato',
  'mf',
  'crescendo',
  'finger',
  'key',
  'time',
  'tempo',
]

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
  // A name it had before runs it as the one it has now does.
  const named = withAnswers(choices)
    .filter((choice): choice is Deed => !isQuestion(choice))
    .filter(({ typed, formerly = [] }) =>
      [typed, ...formerly].some((name) => plain(name) === line),
    )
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
  const where = whereOf(editor)
  const there = COMMANDS.filter((command) => isThere(command, where))
  const choices = choicesOf(there, editor)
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

// What stands under a line for the words so far, the best first, and whether
// the line is something in full that cannot be done, so that Enter does none of
// them and the line says why.
export function lineOffers(
  text: string,
  editor: Editor,
  where: Where,
): { offers: Choice[]; isWhole: boolean } {
  const choices = choicesOf(COMMANDS, editor)
  const line = plain(text)
  if (line === '') {
    const every = new Map(withAnswers(choices).map((one) => [one.typed, one]))
    const names = new Set([...usedFirst(), ...TO_START_WITH])
    const first = [...names].flatMap((typed) => every.get(typed) ?? [])
    const others = choicesFound('', editor, where).filter(
      ({ typed }) => !names.has(typed),
    )
    return { offers: [...first, ...others], isWhole: false }
  }
  const deed = deedIn(text, choices, editor)
  const asked = questionIn(text, choices)
  // Its own answers come before what else begins as the question does, which is
  // itself no way on once it is typed.
  const own = new Set(asked?.question.answers.map(({ typed }) => typed))
  const near = choicesFound(text, editor, where)
    .filter(
      ({ typed }) =>
        typed !== asked?.question.typed &&
        plain(typed) !== plain(deed?.typed ?? ''),
    )
    .toSorted((a, b) => Number(own.has(b.typed)) - Number(own.has(a.typed)))
  const answers = near.length === 0 && asked ? asked.question.answers : near
  const isDone = deed !== undefined && tryOut(deed, editor).isDone
  // A question with no answer after it yet goes on to the first of them, and
  // one with an answer that it doesn't take shows those that it does.
  const isAsking = asked?.answer === '' && answers.length > 0
  const isMistaken =
    !deed && asked !== undefined && !isAsking && near.length === 0
  // A command named whole stands first though it cannot be done here, so that
  // its row says where it can be, and its key.
  const isNamed = deed !== undefined && withAnswers(choices).includes(deed)
  return {
    offers: deed && (isDone || isNamed) ? [deed, ...answers] : answers,
    isWhole: isMistaken || (deed !== undefined && !isDone && !isAsking),
  }
}
