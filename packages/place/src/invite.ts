// An invite code: what lets one new person in at a place, once. Whoever
// runs the place makes it and gives it to that person, and the place holds
// its hash alone.

import { sha256Hex, utf8 } from './bytes.ts'
import { codeOf, newCode } from './codes.ts'

// 80 random bits, which nobody comes upon by trying.
const LENGTH = 16

// A new code as it is given to a person.
export function newInvite(): string {
  return newCode(LENGTH)
}

// The code as it is sent and hashed, however it was typed.
export function inviteOf(typed: string): string {
  return codeOf(typed, LENGTH)
}

// What a place holds of a code.
export function inviteHash(code: string): Promise<string> {
  return sha256Hex(utf8(code))
}
