// Everything that can be run from a menu or from Find:
// each command of the table, each common answer of one that asks, and each
// choice whose answers are commands of their own.

import type { Command } from './command.ts'
import { COMMANDS } from './commands.ts'
import type { Editor } from './editor.ts'
import { found, plain, type Findable } from './finding.ts'
import { isOffered, isThere, type Where } from './lookup.ts'
import { ERASE_PICTURE, type Picture } from './pictures.ts'
import { tryOut } from './tryOut.ts'
import { usedFirst } from './used.ts'

type Said = Required<Pick<Findable, 'title' | 'typed'>> &
  Findable & {
    // What stands under its picture, where its menu or its question is known.
    label: string
    picture?: Picture | undefined
    meaning?: string | undefined
  }

// Something done in one press: a command, with its answer where it asks.
export type Deed = Said & { command: Command; answer: string }

// Something that asks which: a command that takes an answer that is typed, or
// a choice between commands, which has none of its own.
export type Question = Said & {
  asks: string
  answers: Deed[]
  command?: Command
}

export type Choice = Deed | Question

export function isQuestion(choice: Choice): choice is Question {
  return 'asks' in choice
}

// What a command is called where its choice has been named, as "3/4" is of
// "Time from here: 3/4".
function labelOf({ name, oneOf, title }: Command): string {
  return name ?? (oneOf ? title.slice(title.indexOf(': ') + 2) : title)
}

// What is typed to run a command: its typed name, or its title in the same
// plain letters.
export function typedName({ typed, title }: Command): string {
  return typed ?? plain(title.replaceAll(/[:,]/g, ''))
}

// Whether what is typed for a command is worth telling: it is for what is put
// on the music, and not where it is the title over again.
export function isTypedTold({ typed, group }: Command): boolean {
  return typed !== undefined || group !== undefined
}

function saidOf(command: Command): Said {
  const { title, name, formerly, knownAs, words, byTouch, picture } = command
  const typed = typedName(command)
  const label = labelOf(command)
  return {
    title,
    label,
    name,
    typed,
    formerly,
    knownAs,
    words,
    byTouch,
    picture,
  }
}

function deedOf(command: Command): Deed {
  return { ...saidOf(command), command, answer: '' }
}

function answersOf(command: Command, editor: Editor): Deed[] {
  const { title, answers } = command
  return (answers?.(editor) ?? []).map((one) => ({
    title: `${title}: ${one.name}`,
    label: one.name,
    typed: `${typedName(command)} ${one.answer}`,
    // It is read in words too, as “transpose up a tone”.
    formerly: [`${typedName(command)} ${one.name}`],
    words: one.meaning ?? one.words,
    meaning: one.meaning,
    picture: one.picture,
    command,
    answer: one.answer,
  }))
}

// The words that all of these begin with, as "key" of "key G" and "key Bb".
function sharedWords(typed: string[]): string {
  const [first = '', ...others] = typed.map((one) => one.split(' '))
  const all = [first, ...others].map((one) => [...one])
  const [words = []] = all
  const end = words.findIndex((word, index) =>
    all.some((one) => one[index] !== word),
  )
  return words.slice(0, end === -1 ? words.length : end).join(' ')
}

// A choice between commands. It has the picture of the answer in force.
function questionOf(
  name: string,
  commands: Command[],
  editor: Editor,
): Question {
  const answers = commands.map(deedOf)
  const inForce = commands.find(({ isInForce }) => isInForce?.(editor))
  const [first] = commands
  return {
    title: name,
    label: name.replace(' from here', ''),
    typed: sharedWords(answers.map(({ typed }) => typed)),
    words: first?.words,
    picture: (inForce ?? first)?.picture,
    asks: name,
    answers,
  }
}

function choiceOf(command: Command, editor: Editor): Choice {
  return command.ask
    ? {
        ...saidOf(command),
        command,
        asks: command.ask,
        answers: answersOf(command, editor),
      }
    : deedOf(command)
}

// These commands as what there is to choose from, in their order. Those of one
// choice stand together as one question.
export function choicesOf(commands: Command[], editor: Editor): Choice[] {
  const seen = new Set<string>()
  return commands.flatMap((command) => {
    const { oneOf } = command
    if (!oneOf) return choiceOf(command, editor)
    if (seen.has(oneOf)) return []
    seen.add(oneOf)
    const together = commands.filter((one) => one.oneOf === oneOf)
    return questionOf(oneOf, together, editor)
  })
}

function isHere(choice: Choice, where: Where): boolean {
  const commands = isQuestion(choice)
    ? choice.answers.map(({ command }) => command)
    : []
  return [choice.command ?? [], commands]
    .flat()
    .some((command) => isOffered(command, where))
}

function isPutOnMusic(choice: Choice): boolean {
  const { command } = isQuestion(choice)
    ? (choice.answers[0] ?? choice)
    : choice
  return (
    command?.group !== undefined ||
    command?.kind === 'lengths' ||
    command?.kind === 'marks'
  )
}

function isRare({ command }: Choice): boolean {
  return command?.isRare === true
}

// These choices with those that can be done where the editor is first, of those
// the ones used last and most, and then what is put on the music before what
// goes about in the app, with what is wanted less often after both.
function likelyFirst(choices: Choice[], where: Where): Choice[] {
  const used = usedFirst()
  const turnOf = ({ typed }: Choice) => {
    const turn = used.indexOf(typed)
    return turn === -1 ? used.length : turn
  }
  return choices.toSorted(
    (a, b) =>
      Number(isHere(b, where)) - Number(isHere(a, where)) ||
      turnOf(a) - turnOf(b) ||
      Number(isPutOnMusic(b)) - Number(isPutOnMusic(a)) ||
      Number(isRare(a)) - Number(isRare(b)),
  )
}

// Every choice, and with something typed every answer to one, that it may
// mean, the nearest first. Those of a menu that is open come before the rest.
export function choicesFound(
  text: string,
  editor: Editor,
  where: Where,
  ofMenu: Choice[] = [],
): Choice[] {
  const isAll = plain(text) === ''
  const there = COMMANDS.filter((command) => isThere(command, where))
  const choices = choicesOf(there, editor)
  const all = isAll ? choices : withAnswers(choices)
  const names = new Set(withAnswers(ofMenu).map(({ typed }) => typed))
  const near = found(likelyFirst(all, where), text)
  return near.toSorted(
    (a, b) => Number(names.has(b.typed)) - Number(names.has(a.typed)),
  )
}

// These choices, each with its answers after it.
export function withAnswers(choices: Choice[]): Choice[] {
  return choices.flatMap((choice) =>
    isQuestion(choice) ? [choice, ...choice.answers] : choice,
  )
}

// What takes the answer to a question away, where something does.
function takingAway(command: Command): Deed | undefined {
  const { unanswered } = command
  return unanswered === undefined
    ? undefined
    : {
        title: unanswered,
        label: 'None',
        typed: typedName(command),
        picture: ERASE_PICTURE,
        command,
        answer: '',
      }
}

// What a press on a picture does. On an answer that is in force it takes that
// away, as a press does on what is on and has no answer.
export function pressed(deed: Deed, editor: Editor): Deed {
  const isAnswerOn = deed.command.ask !== undefined && isOn(deed, editor)
  return (isAnswerOn && takingAway(deed.command)) || deed
}

// A question answered with what was typed for it, or with nothing.
export function answeredWith(
  { title, typed, picture }: Question,
  command: Command,
  answer: string,
): Deed {
  return {
    title: answer ? `${title}: ${answer}` : title,
    label: answer || title,
    typed: `${typed} ${answer}`.trim(),
    picture,
    command,
    answer,
  }
}

// The answers to a question that what is typed may mean, and what is typed as an
// answer of its own where the question takes one. With nothing typed it is all
// of them, and what takes the answer in force away.
export function answersFound(
  question: Question,
  text: string,
  editor: Editor,
): Deed[] {
  const { command, answers } = question
  const inForce = command?.answered?.(editor) ?? ''
  if (plain(text) === '') {
    const none = command && inForce !== '' ? takingAway(command) : undefined
    return none ? [...answers, none] : answers
  }
  const near = found(
    answers.map((deed) => ({
      ...deed,
      typed: deed.typed.slice(question.typed.length + 1),
      deed,
    })),
    text,
  ).map(({ deed }) => deed)
  const isNamed = answers.some(({ answer }) => plain(answer) === plain(text))
  if (!command || isNamed) return near
  const own = answeredWith(question, command, text.trim())
  return tryOut(own, editor).isDone ? [own, ...near] : [...near, own]
}

// What an answered choice has in force: whether it is so already of what is
// selected.
export function isOn(choice: Choice, editor: Editor): boolean {
  const { command } = choice
  if (!command) return false
  if (!command.ask) return command.isInForce?.(editor) ?? false
  const inForce = command.answered?.(editor) ?? ''
  return isQuestion(choice)
    ? inForce !== ''
    : plain(inForce) === plain(choice.answer)
}
