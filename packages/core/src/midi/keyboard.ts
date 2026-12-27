import type { MidiNote } from './read.ts'

// The notes of a part as one keyboard can play them. A key can't sound twice
// at once: a note ends where its key is struck again, and of two struck
// together one is kept, as long as the longer. `onMerged` is told of the note
// that is gone and the one kept for it.
export function onOneKeyboard<T extends MidiNote>(
  notes: T[],
  onMerged?: (gone: T, kept: T) => void,
): T[] {
  const last = new Map<number, T>()
  return notes
    .toSorted((a, b) => a.start - b.start)
    .flatMap((note) => {
      const before = last.get(note.midi)
      if (before?.start === note.start) {
        before.end = Math.max(before.end, note.end)
        onMerged?.(note, before)
        return []
      }
      if (before) before.end = Math.min(before.end, note.start)
      const own = { ...note }
      last.set(note.midi, own)
      return [own]
    })
}
