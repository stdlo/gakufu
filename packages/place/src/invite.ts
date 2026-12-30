// An invite code: what lets one new person in at a place, once. Whoever
// runs the place makes it and gives it to that person, and the place holds
// its hash alone.

import { sha256Hex, utf8 } from './bytes.ts'

// Digits and capitals without I, L, O, and U, so that none is taken for
// another. There are 32, so a random byte falls on each as often.
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
// Five random bits a letter: 80 bits, which nobody comes upon by trying.
const LENGTH = 16
const READ_AS: Record<string, string> = { O: '0', I: '1', L: '1' }

// Thrown for what can't be an invite code. Its message is for the person
// who typed it.
export class InviteError extends Error {}

// A new code as it is given to a person: `7K2M-Q9XD-4TRB-0HWE`.
export function newInvite(): string {
  const random = crypto.getRandomValues(new Uint8Array(LENGTH))
  const letters = Array.from(random, (byte) => LETTERS[byte % LETTERS.length])
  return letters.join('').replaceAll(/.{4}(?=.)/g, '$&-')
}

// The code as it is sent and hashed, however it was typed.
export function inviteOf(typed: string): string {
  const code = typed
    .toUpperCase()
    .replaceAll(/[\s-]/g, '')
    .replaceAll(/[OIL]/g, (letter) => READ_AS[letter] ?? letter)
  if (
    code.length !== LENGTH ||
    ![...code].every((letter) => LETTERS.includes(letter))
  ) {
    throw new InviteError(`A code has ${LENGTH} letters and digits.`)
  }
  return code
}

// What a place holds of a code.
export function inviteHash(code: string): Promise<string> {
  return sha256Hex(utf8(code))
}
