// A number that stands for a text or for bytes: the same for the same ones, and
// all but surely another for any others. It is the FNV-1a hash, in 32 bits, and
// says nothing of who wrote them.

const START = 0x811c9dc5

function withNext(hash: number, next: number): number {
  return Math.imul(hash ^ next, 0x01000193)
}

export function hashOf(text: string): number {
  let hash = START
  for (let index = 0; index < text.length; index += 1) {
    hash = withNext(hash, text.charCodeAt(index))
  }
  return hash >>> 0
}

export function hashOfBytes(bytes: Uint8Array): number {
  return bytes.reduce(withNext, START) >>> 0
}
