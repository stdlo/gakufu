// Every action the editor has, in one list, which is also the one table
// of its keys: the key handler, the list of a mode's keys, the key hints,
// and the README's tables are all read from it, so none of them can say a
// key the others don't. Its entries are written in a file for each kind.

import type { Command } from './command.ts'
import { COMPARING_COMMANDS } from './comparingCommands.ts'
import { MARK_COMMANDS } from './markCommands.ts'
import { MODE_COMMANDS } from './modeCommands.ts'
import { NOTE_COMMANDS } from './noteCommands.ts'
import { SCORE_COMMANDS } from './scoreCommands.ts'

export const COMMANDS: Command[] = [
  ...MODE_COMMANDS,
  ...NOTE_COMMANDS,
  ...MARK_COMMANDS,
  ...SCORE_COMMANDS,
  ...COMPARING_COMMANDS,
]
