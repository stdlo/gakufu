// How the frets of one string of a tab lead from one to the next: hammer-ons
// (h), pull-offs (p), slides (/, \, or s), and bends (b or ^) with their
// releases (r), by what is written between the frets and after them.

import { BENT_BY, type Bend, type BentBy, type Note } from '../model.ts'

export type Techniques = Pick<Note, 'legato' | 'slideIn' | 'slideOut' | 'bend'>

// A fret of a string at its column, as many columns wide as it has digits.
export type StringFret = {
  column: number
  width: number
  fret: number
} & Techniques

// How far a bend goes that the tab says nothing more of.
const WHOLE_TONE: BentBy = 2

// A bend right after its fret: to the fret whose pitch it goes to, which may
// be in parentheses, or by a part of a tone, and then let back, most often
// with the fret it is let back to.
const BEND = /^[b^](?:(1\/[24])(?!\d)|\(?(\d{1,2})\)?)?(?:r\(?(\d{1,2})?\)?)?/i

// The bend written after a fret, and how many columns it takes. A number that
// is no higher than the fret within two tones is another note's.
function bendAfter(
  text: string,
  fret: number,
): { bend: Bend; width: number } | undefined {
  const [written = '', part, to] = BEND.exec(text) ?? []
  if (!written || fret === 0) return undefined
  const by =
    part === undefined
      ? to === undefined
        ? WHOLE_TONE
        : BENT_BY.find((amount) => amount === Number(to) - fret)
      : part === '1/2'
        ? 1
        : 0.5
  if (by === undefined) return { bend: { by: WHOLE_TONE }, width: 1 }
  const isReleased = /r/i.test(written)
  return {
    bend: { by, ...(isReleased && { released: true }) },
    width: written.length,
  }
}

const WAYS: Record<string, 'up' | 'down'> = { '/': 'up', '\\': 'down' }

// What stands between two frets, with the marks that are read from it.
type Between = { before: Techniques; after: Techniques; read: RegExp }

// What is written between a fret and the next, either of which may be the end
// of the measure: how the one leads to the other, or a slide off the first or
// into the second.
function readBetween(
  text: string,
  hasBefore: boolean,
  hasAfter: boolean,
): Between | undefined {
  // A wave after a fret, or a parenthesis round one, parts nothing.
  const near = text.replaceAll(/[~()]/g, '').toLowerCase()
  const marks = near.replaceAll('-', '')
  if (hasBefore && hasAfter) {
    if (marks === 'h')
      return { before: { legato: 'hammerOn' }, after: {}, read: /h/i }
    if (marks === 'p')
      return { before: { legato: 'pullOff' }, after: {}, read: /p/i }
  }
  if (!/^[/\\s]+$/.test(marks)) return undefined
  // A line that touches one of the two frets and not the other is a slide off
  // it or into it. Anywhere else it leads from one to the other.
  const off = hasBefore ? WAYS[near[0] ?? ''] : undefined
  const into = hasAfter ? WAYS[near.at(-1) ?? ''] : undefined
  const isOne = marks.length === 1
  if (isOne && hasBefore && hasAfter && Boolean(off) === Boolean(into)) {
    return { before: { legato: 'slide' }, after: {}, read: /[/\\s]/i }
  }
  if (!off && !into) return undefined
  return {
    before: off ? { slideOut: off } : {},
    after: into ? { slideIn: into } : {},
    read: /[/\\]/g,
  }
}

// The frets that are plucked or led to on one string, each with how it is
// played, and the string without the marks that say so. The number that a
// bend goes to, or back to, is no note of its own.
export function readTechniques(
  row: string,
  frets: StringFret[],
): { frets: StringFret[]; left: string } {
  const played: StringFret[] = []
  let left = row
  const take = (from: number, to: number, marks: RegExp) => {
    const rest = left.slice(from, to).replaceAll(marks, '-')
    left = left.slice(0, from) + rest + left.slice(to)
  }
  let before: StringFret | undefined
  // Where the fret before ends, with the bend after it.
  let end = 0
  const readTo = (to: number, after: StringFret | undefined) => {
    const isOpen = (fret: StringFret | undefined) => fret?.fret === 0
    const between = readBetween(
      row.slice(end, to),
      before !== undefined,
      after !== undefined,
    )
    if (!between) return
    const { slideOut } = between.before
    // An open string has no fret to slide off or into.
    if (slideOut && isOpen(before)) return
    if (between.after.slideIn && isOpen(after)) return
    if (before) Object.assign(before, between.before)
    if (after) Object.assign(after, between.after)
    take(end, to, new RegExp(between.read, 'gi'))
  }
  for (const fret of frets) {
    if (fret.column < end) continue
    const own = { ...fret }
    readTo(fret.column, own)
    played.push(own)
    before = own
    end = fret.column + fret.width
    const bent = bendAfter(row.slice(end), fret.fret)
    if (!bent) continue
    own.bend = bent.bend
    take(end, end + bent.width, /./g)
    end += bent.width
  }
  readTo(row.length, undefined)
  return { frets: played, left }
}
