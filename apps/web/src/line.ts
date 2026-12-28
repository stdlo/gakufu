// The typed line: what is typed after `:` runs a command by the name the
// table of commands gives it to be typed by, so the line is another way
// to the same commands and no list of its own.

import type { Command } from './command.ts'
import { COMMANDS } from './commands.ts'

// What Enter would do with a line: the words that say it, and the command
// it runs with the answer that command asks for, when it runs one.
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

const TAKES = `The line takes ${KINDS.join(', ')}, each with what it is to be`

// What a pianist would type that the score cannot hold yet, or that the
// line does not take yet, each with the words that say so.
const NOT_YET: [RegExp, string][] = [
  [
    /^(p{1,3}|m[pf]|f{1,3}|sfz?|fp)$/,
    'Dynamics are not typed here yet: the command list, on Ctrl+K, has ' +
      'pp to ff.',
  ],
  [
    /^tempo\s+\D/,
    'Tempo words such as Allegro are not in Gakufu yet: type the beats a ' +
      'minute, as in "tempo 72".',
  ],
  [
    /^(fine|segno|coda|to coda|d\.?[cs]\.?( al (fine|coda))?)$/,
    'Jumps such as Fine and D.C. al Fine are not in Gakufu yet.',
  ],
]

// What follows a kind's word in each typed name of that kind: 'G', '3/4'.
function valuesOf(kind: string): string[] {
  return TYPED.filter(({ typed }) => kindOf(typed) === kind).map(({ typed }) =>
    typed.slice(kind.length + 1),
  )
}

// Reads a typed line. Capitals and extra spaces make no difference.
export function readLine(text: string): Line {
  const words = text.trim().split(/\s+/)
  const typed = words.join(' ').toLowerCase()
  const [kind = ''] = typed.split(' ')
  if (typed === '') return { says: `${TAKES}.` }
  const later = NOT_YET.find(([pattern]) => pattern.test(typed))
  if (later) return { says: later[1] }
  const command = TYPED.find((one) =>
    one.ask ? one.typed === kind : one.typed.toLowerCase() === typed,
  )
  if (command?.ask) {
    const answer = words.slice(1).join(' ')
    return {
      says: `${command.title}: ${answer || command.ask}`,
      run: { command, answer },
    }
  }
  if (command) return { says: command.title, run: { command, answer: '' } }
  if (KINDS.includes(kind)) {
    return {
      says: `After "${kind}" comes one of ${valuesOf(kind).join(', ')}.`,
    }
  }
  return { says: `${TAKES}: "${kind}" is none of them.` }
}
