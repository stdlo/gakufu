// A number that stands for a text: the same for the same text, and all but
// surely another for any other. It is the FNV-1a hash, in 32 bits, and says
// nothing of who wrote the text.
export function hashOf(text: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193)
  }
  return hash >>> 0
}
