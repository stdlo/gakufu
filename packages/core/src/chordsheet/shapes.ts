// The shapes of chords a text gives: the frets of a chord beside its name, as
// "G 320003", "Am: x02210", or "E 022100 (barre)", from the lowest string up.

import { chordsInBracket } from '../tab/chordLine.ts'
import { blanked, type IsChordName } from '../tab/words.ts'

// The frets of a chord on six strings, "x" for one that is not played, as
// "x02210" or "x-10-12-12-11-10".
const SHAPE =
  /(?<![^\s([:=])(?:[x\d]{6}|[x\d]{1,2}(?:[ ,-][x\d]{1,2}){5})(?![^\s)\],;])/gi

const REMARK = /\([^()]*\)/g

// Whether a line tells of chords' shapes, with no chord on it that has none.
// Six digits may be a number that is sung, so beside other words a shape has
// an "x" in it.
export function isAboutShapes(text: string, isChordName: IsChordName): boolean {
  const shapes = [...text.matchAll(SHAPE)]
  if (shapes.length === 0) return false
  const others = blanked(blanked(text, SHAPE).text, REMARK)
    .text.split(/[\s:=]+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word) && !/^m(aj|in)or$/i.test(word))
  const names = others.filter(
    (word) => chordsInBracket(word, isChordName).length > 0,
  )
  return (
    names.length <= shapes.length &&
    (names.length === others.length ||
      shapes.some(([shape]) => /x/i.test(shape)))
  )
}

export type GivenShape = {
  name: string
  // The frets as they are written.
  written: string
  // The fret of each string, the lowest string first, and none for one that
  // is not played.
  frets: (number | undefined)[]
}

function fretsOf(written: string): GivenShape['frets'] {
  const frets = /[ ,-]/.test(written) ? written.split(/[ ,-]/) : [...written]
  return frets.map((fret) => (/x/i.test(fret) ? undefined : Number(fret)))
}

// Frets as a sheet writes them: "x02210", or "x-10-12-12-11-10" when one has
// two digits.
export function writtenShape(frets: GivenShape['frets']): string {
  const isLong = frets.some((fret = 0) => fret > 9)
  return frets.map((fret) => fret ?? 'x').join(isLong ? '-' : '')
}

// The shapes on a line, each with the last chord named before it. One with
// no name before it is left out.
export function shapesIn(text: string, isChordName: IsChordName): GivenShape[] {
  let from = 0
  return [...text.matchAll(SHAPE)].flatMap(({ 0: written, index }) => {
    const before = text
      .slice(from, index)
      .replace(/([A-G][#b]?) ?minor\b/i, '$1m')
    from = index + written.length
    const name = before
      .split(/[\s:=(]+/)
      .flatMap((word) => chordsInBracket(word, isChordName))
      .at(-1)
    return name ? [{ name, written, frets: fretsOf(written) }] : []
  })
}
