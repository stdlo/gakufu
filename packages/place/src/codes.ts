// A code that a person types: letters and digits that are not taken for one
// another, made at random.

// Digits and capitals without I, L, O, and U, so that none is taken for
// another. There are 32, so a random byte falls on each as often, and each
// is five random bits.
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const READ_AS: Record<string, string> = { O: '0', I: '1', L: '1' }

// Thrown for what can't be such a code. Its message is for the person who
// typed it.
export class CodeError extends Error {}

// A new code of that many letters as it is shown to a person, in groups of
// four: `7K2M-Q9XD-4TRB-0HWE`.
export function newCode(length: number): string {
  const random = crypto.getRandomValues(new Uint8Array(length))
  const letters = Array.from(random, (byte) => LETTERS[byte % LETTERS.length])
  return letters.join('').replaceAll(/.{4}(?=.)/g, '$&-')
}

// The code as it is used, however it was typed.
export function codeOf(typed: string, length: number): string {
  const code = typed
    .toUpperCase()
    .replaceAll(/[\s-]/g, '')
    .replaceAll(/[OIL]/g, (letter) => READ_AS[letter] ?? letter)
  if (
    code.length !== length ||
    ![...code].every((letter) => LETTERS.includes(letter))
  ) {
    throw new CodeError(`A code has ${length} letters and digits.`)
  }
  return code
}
