// Which character of a line stands under a column of the line over it. Lines
// are typed one over another in letters of one width, where a letter of Chinese,
// Japanese, or Korean takes two columns and an accent over a letter none.

// The wide characters of Unicode's annex 11, East Asian Width, in the blocks
// they are in.
const WIDE =
  /^[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\ua960-\ua97f\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u
const NO_WIDTH = /^[\p{M}\p{Cf}]/u

const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

function widthOf(character: string): number {
  if (NO_WIDTH.test(character)) return 0
  return WIDE.test(character) ? 2 : 1
}

type Cell = { index: number; column: number; width: number }

function cellsOf(text: string): Cell[] {
  let column = 0
  return Array.from(characters.segment(text), ({ segment, index }) => {
    const cell = { index, column, width: widthOf(segment) }
    column += cell.width
    return cell
  })
}

export type Columns = {
  // The column a character of the text stands at, and past its end the ones
  // that spaces would.
  columnOf: (index: number) => number
  // The index of the character that stands at a column.
  indexAt: (column: number) => number
}

export function columnsOf(text: string): Columns {
  const cells = cellsOf(text)
  const last = cells.at(-1)
  const end = last ? last.column + last.width : 0
  return {
    columnOf: (index) =>
      index >= text.length
        ? end + index - text.length
        : (cells.findLast((cell) => cell.index <= index)?.column ?? 0),
    indexAt: (column) =>
      column >= end
        ? text.length + column - end
        : (cells.findLast((cell) => cell.width > 0 && cell.column <= column)
            ?.index ?? 0),
  }
}

// Whether every character of a text stands at the column of its index, so that
// chords over it can be lined up in any editor.
export function isEvenlySpaced(text: string): boolean {
  return cellsOf(text).every(
    ({ index, column, width }) => index === column && width === 1,
  )
}

// Where the characters of a text start, and its end. An accent typed after a
// letter is one character with it.
export function startsOfCharacters(text: string): Set<number> {
  return new Set([...cellsOf(text).map(({ index }) => index), text.length])
}
