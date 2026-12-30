// Where syncing stands, in words: what is wrong, and what to do.

import { WAITING, type Standing } from '../place.ts'

const STANDING_WORDS: Record<Standing, string> = {
  asking: 'Syncing.',
  kept: 'Synced.',
  behind: 'Not synced yet. A change waits for the open score.',
  waiting: WAITING,
  down: 'Not synced yet. The server is down. Trying again.',
  copied: 'Changed on two devices. Both are kept: delete one.',
  full: 'Not synced. Your room is full: delete some scores.',
  tooLarge: 'Not synced. A score is too large: split it in two.',
  clock: 'Not synced. Set this device’s clock.',
  noNewKeys: 'The server doesn’t know you. Start again with a new code.',
  blocked: 'The server has blocked you. Ask who runs it.',
  noFiles: 'The server has no room for files.',
  roomFull: 'Your room is full. Delete a book you don’t need.',
  serverFull: 'The server is full. Ask who runs it.',
  manyFiles: 'A lot was sent today. The rest goes tomorrow.',
  noFile: 'Some pages aren’t on the server yet.',
  wrongInvite: 'No such code. Check each letter.',
  usedInvite: 'This code was used. Used it yourself? Type the words.',
  tooManyTries: 'Too many codes were tried. Wait a minute.',
  noHandover: 'That code is wrong, used, or too old. Show a new one.',
  refused: 'The server refused. Ask who runs it.',
  wrong: 'The server gave a wrong answer. Ask who runs it.',
  newer: 'Not synced. Reload for a newer Gakufu.',
  older: 'The server is too old for this Gakufu. Ask who runs it.',
  noWords: 'Passkeys are gone. Options, “Syncing”: check your words.',
  failed: 'Syncing failed. Reload the page.',
}

export function wordsOf(standing: Standing): string {
  return STANDING_WORDS[standing]
}

// The same of a wrong answer, with the title of the score it was for, when
// that has one here.
export function wrongFor(title: string | undefined): string {
  return title === undefined
    ? wordsOf('wrong')
    : `Not synced: “${title}”. The server gave a wrong answer.`
}
