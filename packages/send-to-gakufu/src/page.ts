// What a tab's page on Ultimate Guitar shows, read from what the site's own
// scripts keep in `window.UGAPP`. The page comes with it written in an element
// too, which those scripts take out as they start. The site may change it at
// any time, so nothing in it is taken for granted.

import {
  withoutSiteMarks,
  type SheetOnPage,
  type StrumOnPage,
} from '@gakufu/core/sheetFragment'

// Thrown when a page has no sheet to take. Its message is for the person
// looking at the page.
export class NoSheetError extends Error {}

function at(value: unknown, ...path: string[]): unknown {
  return path.reduce<unknown>(
    (inside, key) =>
      typeof inside === 'object' && inside !== null
        ? Reflect.get(inside, key)
        : undefined,
    value,
  )
}

function textAt(value: unknown, ...path: string[]): string {
  const found = at(value, ...path)
  return typeof found === 'string' ? found.trim() : ''
}

// The site has the highest string first, and -1 for one that is not played.
function fretsOf(shape: unknown): (number | null)[] {
  const frets = at(shape, 'frets')
  if (!Array.isArray(frets)) return []
  return frets
    .toReversed()
    .map((fret: unknown) =>
      typeof fret === 'number' && fret >= 0 ? fret : null,
    )
}

// The first of the shapes the site has for each chord, which is the one the
// page draws.
function shapesIn(applicature: unknown): SheetOnPage['shapes'] {
  return Object.entries(applicature ?? {}).flatMap(([name, shapes]) => {
    const frets = fretsOf(at(shapes, '0'))
    return frets.length > 0 ? [{ name, frets }] : []
  })
}

// The strum patterns the page draws. A pattern whose steps can't be read is
// left out, and the sheet is still whole.
function strumsIn(strummings: unknown): StrumOnPage[] {
  if (!Array.isArray(strummings)) return []
  return strummings.flatMap((strumming: unknown) => {
    const tempo = Math.round(Number(at(strumming, 'bpm')))
    const division = Number(at(strumming, 'denuminator'))
    const steps = at(strumming, 'measures')
    const codes = Array.isArray(steps)
      ? steps.map((step: unknown) => Number(at(step, 'measure')))
      : []
    if (codes.length === 0 || !codes.every(Number.isInteger)) return []
    return [
      {
        part: textAt(strumming, 'part'),
        tempo: tempo > 0 ? tempo : 0,
        division,
        triplets: Boolean(at(strumming, 'is_triplet')),
        codes,
      },
    ]
  })
}

function capoIn(meta: unknown): number {
  const capo = Number(at(meta, 'capo'))
  return Number.isInteger(capo) && capo >= 1 && capo <= 12 ? capo : 0
}

// Whom the site shows the tab to, in its own word, or nothing where the page
// does not say.
function accessTo(tab: unknown): string {
  return textAt(tab, 'tab_access_type')
}

const PUBLIC = 'public'

// Whether the site says that it keeps the tab for those who pay or sign in.
function isKeptBack(tab: unknown): boolean {
  const access = accessTo(tab)
  return (
    (access !== '' && access !== PUBLIC) ||
    /^(official|pro)$/i.test(textAt(tab, 'type'))
  )
}

// The sheet in what the site keeps in `UGAPP`, for the page at this path.
export function sheetIn(app: unknown, path: string): SheetOnPage {
  const page = at(app, 'store', 'page', 'data')
  if (page === undefined) {
    throw new NoSheetError(
      'This page couldn’t be read. Paste the tab’s text in Gakufu.',
    )
  }
  const tab = at(page, 'tab')
  if (isKeptBack(tab)) {
    throw new NoSheetError(
      'For those who pay or sign in: nothing taken. Open a free tab.',
    )
  }
  // The site may show another tab without loading the page anew, and the data
  // is then still the first one's.
  const [, shown] = /(\d+)\/?$/.exec(path) ?? []
  const id = at(tab, 'id')
  if (shown && id !== undefined && String(id) !== shown) {
    throw new NoSheetError('The page has changed. Reload it, then try again.')
  }
  const view = at(page, 'tab_view')
  const content = at(view, 'wiki_tab', 'content')
  const text =
    typeof content === 'string'
      ? withoutSiteMarks(content).replaceAll('\r\n', '\n')
      : ''
  if (!text.trim()) {
    throw new NoSheetError(
      'No tab in text here. Open a tab’s page, then try again.',
    )
  }
  // A tab that is not said to be free may be one that is kept back.
  if (accessTo(tab) !== PUBLIC) {
    throw new NoSheetError(
      'Not known to be free, so nothing is taken. Paste its text.',
    )
  }
  const meta = at(view, 'meta')
  return {
    text,
    title: textAt(tab, 'song_name'),
    artist: textAt(tab, 'artist_name'),
    capo: capoIn(meta),
    tuning: textAt(meta, 'tuning', 'value'),
    key: textAt(meta, 'tonality') || textAt(tab, 'tonality_name'),
    shapes: shapesIn(at(view, 'applicature')),
    strums: strumsIn(at(view, 'strummings')),
  }
}
