// The text a score has over its music and under it: what a book says of an
// exercise, as "Play it again in every key you know, slowly at first."
// It says things to the player and changes nothing in the playing.

import { produce } from 'immer'
import { LONGEST_TEXT } from './fileValues.ts'
import type { Score, Side } from './model.ts'

const TEXT_FIELDS = { above: 'textAbove', below: 'textBelow' } as const

// Text as a score keeps it: its lines and the empty lines between its
// paragraphs, with nothing at their ends, and with no control characters and
// none of those that turn the direction of the text round them, by which it
// could be shown as another than it is.
export function plainLines(text: string): string {
  return text
    .replaceAll(/\r\n?/g, '\n')
    .replaceAll(/[\u202a-\u202e\u2066-\u2069]/g, '')
    .replaceAll(/[^\P{Cc}\n]+/gu, ' ')
    .replaceAll(/ *\n */g, '\n')
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim()
}

export function isScoreText(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value !== '' &&
    value.length <= LONGEST_TEXT.scoreText &&
    plainLines(value) === value
  )
}

// Writes the text over the music or under it. Empty text takes away what is
// there.
export function setScoreText(score: Score, side: Side, text: string): Score {
  const plain = plainLines(text)
  if (plain.length > LONGEST_TEXT.scoreText) {
    throw new RangeError('The text is longer than a file holds')
  }
  const field = TEXT_FIELDS[side]
  return produce(score, (draft) => {
    if (plain === '') delete draft[field]
    else draft[field] = plain
  })
}
