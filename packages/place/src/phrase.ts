// A person's secret as 24 words to write down, as BIP-39 writes 256 bits:
// eleven bits to a word, with eight bits of the secret's SHA-256 at the end,
// which tell a wrong word.

import { sha256 } from './bytes.ts'
import { SECRET_BYTES } from './identity.ts'
import { WORDS } from './wordList.ts'

export const PHRASE_WORDS = 24

// Thrown for words that are not a phrase. Its message is for the person who
// typed them.
export class PhraseError extends Error {}

function bitsOf(values: Iterable<number>, width: number): string {
  return Array.from(values, (value) =>
    value.toString(2).padStart(width, '0'),
  ).join('')
}

function numbersOf(bits: string, width: number): number[] {
  const numbers: number[] = []
  for (let at = 0; at < bits.length; at += width) {
    numbers.push(Number.parseInt(bits.slice(at, at + width), 2))
  }
  return numbers
}

export async function phraseOf(
  secret: Uint8Array<ArrayBuffer>,
): Promise<string[]> {
  const [check = 0] = await sha256(secret)
  return numbersOf(bitsOf([...secret, check], 8), 11).map(
    (index) => WORDS[index] ?? '',
  )
}

// The secret a phrase holds, however it was spaced and capitalized.
export async function secretOf(
  phrase: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const typed = phrase.trim().toLowerCase().split(/\s+/)
  if (typed.length !== PHRASE_WORDS) {
    throw new PhraseError(`${PHRASE_WORDS} words are needed.`)
  }
  const indexes = typed.map((word) => WORDS.indexOf(word))
  const unknown = typed[indexes.indexOf(-1)]
  if (unknown !== undefined) {
    throw new PhraseError(`“${unknown}” is not one of the words.`)
  }
  const bytes = Uint8Array.from(numbersOf(bitsOf(indexes, 11), 8))
  const secret = bytes.slice(0, SECRET_BYTES)
  const [check] = await sha256(secret)
  if (check !== bytes[SECRET_BYTES]) {
    throw new PhraseError('A word is wrong, or out of its place.')
  }
  return secret
}
