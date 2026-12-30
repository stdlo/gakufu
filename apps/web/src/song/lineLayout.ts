// Where a line of words may break, and which letters each chord stands over.
// How wide a letter is is known to nobody here: what must stay together is said,
// and the browser breaks the line.

import type { PlacedChord, WordsLine } from '@gakufu/song'

// What stands over the words: a chord, with its number among those of the line,
// or something else that is written there.
export type Mark = { chord: PlacedChord; index: number } | { text: string }

// Some letters, and what stands over the first of them.
type Chunk = { over?: Mark; text: string }

// Letters that stay on one line.
export type Unit = Chunk[]

type Placed = { at: number; mark: Mark }

function marksOf({ chords, over = [] }: WordsLine): Placed[] {
  return [
    ...chords.map((chord, index) => ({
      at: chord.at,
      mark: { chord, index },
    })),
    ...over.map(({ at, text }) => ({ at, mark: { text } })),
  ].toSorted((one, other) => one.at - other.at)
}

export function markText(mark: Mark): string {
  if (!('chord' in mark)) return mark.text
  const { before = '', name, after = '' } = mark.chord
  return before + name + after
}

// Where the word that a place is in ends, or the place itself between words.
function endOfWord(text: string, at: number): number {
  const rest = text.slice(at)
  return at + (/^\S*/.exec(rest)?.[0].length ?? 0)
}

// As many spaces as say that a chord stands by itself, before the next word.
const APART = 3

// How far the letters under a mark go: up to the next mark or the end of its
// word, and over the words after it that it would lie on. One right before a
// word stands over that.
function endUnder(text: string, { at, mark }: Placed, next: number): number {
  const width = markText(mark).length
  const spaces = text.slice(at).search(/\S/)
  if (spaces >= APART || spaces === -1) return at
  let end = Math.min(next, endOfWord(text, at + spaces))
  while (end < next && end < text.length && end - at < width) {
    const word = text.slice(end).search(/\S/)
    if (word === -1) break
    end = endOfWord(text, end + word)
  }
  return Math.min(end, next)
}

// The words of a text with nothing over them, each a unit.
function plainWords(text: string): Unit[] {
  return (text.match(/\S+/g) ?? []).map((word) => [{ text: word }])
}

// A line as the units it breaks between, from left to right, with a space
// between each and the next. A chord inside a word breaks no word.
export function unitsOf(line: WordsLine): Unit[] {
  const { text } = line
  const marks = marksOf(line)
  const units: Unit[] = []
  let done = 0
  marks.forEach((placed, index) => {
    const { at, mark } = placed
    units.push(...plainWords(text.slice(done, at)))
    const end = endUnder(text, placed, marks[index + 1]?.at ?? text.length)
    const chunk = { over: mark, text: text.slice(at, end).trim() }
    const isInWord = at > 0 && /^\S\S/.test(text.slice(at - 1, at + 1))
    if (isInWord) units.at(-1)?.push(chunk)
    else units.push([chunk])
    done = end
  })
  units.push(...plainWords(text.slice(done)))
  return units
}
