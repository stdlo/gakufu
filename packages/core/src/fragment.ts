// What a web address carries in its fragment, the part after the `#`, which a
// browser keeps to itself and sends to no server: some bytes written in
// letters, digits, `-`, and `_`, and a check that they came whole.

import { Inflate } from 'fflate'
import { hashOf } from './hash.ts'

export const CHECK_LENGTH = 8

// It is of letters and digits alone, since a chat may leave a dash that ends
// an address out of it.
export function checkOf(text: string): string {
  return hashOf(text).toString(16).padStart(CHECK_LENGTH, '0')
}

export function toBase64Url(bytes: Uint8Array): string {
  const characters = Array.from(bytes, (byte) => String.fromCharCode(byte))
  return btoa(characters.join(''))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

export function fromBase64Url(text: string): Uint8Array {
  const characters = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(characters, (character) => character.charCodeAt(0))
}

// Thrown when compressed bytes expand past the most that is wanted of them.
export class ExpandsTooFarError extends Error {}

// How many compressed bytes are expanded at a time. Each byte becomes about a
// thousand at most, so no step goes far past the limit before it is noticed.
const STEP = 1024

// The text in bytes compressed as RFC 1951 has it. A few of them can expand to
// more than memory holds, so it stops once there are more than `most`.
export function expand(bytes: Uint8Array, most: number): string {
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  const inflater = new Inflate((chunk, isLast) => {
    size += chunk.length
    if (size > most) throw new ExpandsTooFarError()
    text += decoder.decode(chunk, { stream: !isLast })
  })
  for (let at = 0; at < bytes.length; at += STEP) {
    inflater.push(bytes.subarray(at, at + STEP), at + STEP >= bytes.length)
  }
  return text
}
