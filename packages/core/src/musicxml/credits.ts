// The text on a score's page, which MusicXML has as credits with their places
// on it.

import type { Score, Side } from '../model.ts'
import { textThatFits } from '../names.ts'
import { plainLines } from '../scoreText.ts'
import type { Reporter } from './report.ts'
import {
  child,
  childNumber,
  childrenNamed,
  element,
  toNumber,
  type XmlElement,
} from './xml.ts'

// The height of a page of A4 in tenths of a staff space, at the size most music
// is printed: a page whose height a file leaves out.
const USUAL_PAGE = 1700

// How far text under the music is from the bottom of the page, in tenths.
const FOOT = 100

// Kinds of credit that a score has elsewhere or not at all.
const NOT_TEXT = [
  'title',
  'composer',
  'arranger',
  'lyricist',
  'rights',
  'page number',
  'part name',
]

function wordsOf(credit: XmlElement): string {
  return childrenNamed(credit, 'credit-words')
    .map(({ text }) => text)
    .join('')
    .trim()
}

function sideOf(credit: XmlElement, pageHeight: number): Side {
  const up = childrenNamed(credit, 'credit-words')
    .map(({ attributes }) => toNumber(attributes['default-y']))
    .find((y) => y !== undefined)
  return up !== undefined && up < pageHeight / 2 ? 'below' : 'above'
}

// Whether text is a page number: one number, whatever signs stand round it, and
// no letter of any script.
function isPageNumber(words: string): boolean {
  return words.match(/\p{Nd}+/gu)?.length === 1 && !/\p{L}/u.test(words)
}

// The text of a file's first page over and under its music. `known` is what of
// the page the score has already, as its title.
export function readCredits(
  root: XmlElement,
  known: (string | undefined)[],
  reporter: Reporter,
): Pick<Score, 'textAbove' | 'textBelow'> {
  const layout = child(child(root, 'defaults'), 'page-layout')
  const height = childNumber(layout, 'page-height') ?? USUAL_PAGE
  const texts: Record<Side, string[]> = { above: [], below: [] }
  let onLaterPages = 0
  for (const credit of childrenNamed(root, 'credit')) {
    const words = wordsOf(credit)
    const kinds = childrenNamed(credit, 'credit-type').map(({ text }) =>
      text.trim(),
    )
    const isKnown = known.includes(words) || isPageNumber(words)
    if (words === '' || isKnown) continue
    if (kinds.some((kind) => NOT_TEXT.includes(kind))) continue
    if ((credit.attributes['page'] ?? '1') === '1') {
      texts[sideOf(credit, height)].push(words)
    } else {
      onLaterPages += 1
    }
  }
  if (onLaterPages > 0) {
    reporter.dropped('Text printed on later pages', 0, onLaterPages)
  }
  const textOn = (side: Side) => {
    const text = plainLines(texts[side].join('\n'))
    const fits = textThatFits('scoreText', text).trimEnd()
    if (fits !== text) {
      reporter.changed(`The text ${side} the music, cut: it was too long`, 0)
    }
    return fits
  }
  const textAbove = textOn('above')
  const textBelow = textOn('below')
  return { ...(textAbove && { textAbove }), ...(textBelow && { textBelow }) }
}

// The text of a score as credits. A program that finds credits in a file may
// take the title and the composer from them alone, so those are written too.
export function writeCredits(score: Score): XmlElement[] {
  const { title, composer, textAbove, textBelow } = score
  if (textAbove === undefined && textBelow === undefined) return []
  const credit = (
    kind: string | undefined,
    place: Record<string, string>,
    text: string | undefined,
  ) =>
    text === undefined
      ? []
      : [
          element('credit', { page: '1' }, [
            ...(kind ? [element('credit-type', {}, kind)] : []),
            element('credit-words', place, text),
          ]),
        ]
  const over = { valign: 'top' }
  return [
    ...credit('title', { justify: 'center', ...over }, title),
    ...credit('composer', { justify: 'right', ...over }, composer),
    ...credit(undefined, { justify: 'left', ...over }, textAbove),
    ...credit(
      undefined,
      { justify: 'left', valign: 'bottom', 'default-y': String(FOOT) },
      textBelow,
    ),
  ]
}
