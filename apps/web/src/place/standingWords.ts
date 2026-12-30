// Where syncing with a place stands, in words.

import { WAITING, type Standing } from '../place.ts'

const STANDING_WORDS: Record<Standing, string> = {
  asking: 'Asking the place.',
  kept: 'Kept at the place.',
  behind: 'A change waits for the open score.',
  waiting: WAITING,
  down: 'The place is down. Trying again.',
  copied: 'A second copy made.',
  full: 'The place is full.',
  tooLarge: 'A score is too large for the place.',
  clock: 'Check this device’s clock.',
  noNewKeys: 'The place takes no one new.',
  blocked: 'The place has blocked you.',
  refused: 'The place refused.',
  wrong: 'The place gave a wrong answer.',
  newer: 'Reload for a newer Gakufu.',
  older: 'The place is too old for this Gakufu.',
  failed: 'Asking the place failed. Reload the page.',
}

export function wordsOf(standing: Standing): string {
  return STANDING_WORDS[standing]
}

// The same of a wrong answer, with the title of the score it was for, when
// that has one here.
export function wrongFor(title: string | undefined): string {
  return title === undefined
    ? wordsOf('wrong')
    : `The place gave a wrong answer for “${title}”.`
}
