// What a tab's page on Ultimate Guitar shows, read from the data the site
// puts in the page for its own scripts: JSON in the `data-content` of the
// element with the class `js-store`. The site may change it at any time, so
// nothing in it is taken for granted.

import type { SheetOnPage } from '@gakufu/core/sheetFragment'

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

function parsed(data: string | undefined): unknown {
  try {
    return JSON.parse(data ?? '')
  } catch {
    return undefined
  }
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

function capoIn(meta: unknown): number {
  const capo = Number(at(meta, 'capo'))
  return Number.isInteger(capo) && capo >= 1 && capo <= 12 ? capo : 0
}

// Whether the site keeps the tab for those who pay or sign in.
function isKeptBack(tab: unknown): boolean {
  const access = textAt(tab, 'tab_access_type')
  return (
    (access !== '' && access !== 'public') ||
    /^(official|pro)$/i.test(textAt(tab, 'type'))
  )
}

// The sheet in a page's data, for the page at this path.
export function sheetIn(data: string | undefined, path: string): SheetOnPage {
  const page = at(parsed(data), 'store', 'page', 'data')
  const tab = at(page, 'tab')
  if (isKeptBack(tab)) {
    throw new NoSheetError(
      'The site keeps this tab for those who pay or sign in, so Gakufu takes ' +
        'nothing from it. Open one of the song’s free tabs instead.',
    )
  }
  // The site may show another tab without loading the page anew, and the data
  // is then still the first one's.
  const [, shown] = /(\d+)\/?$/.exec(path) ?? []
  const id = at(tab, 'id')
  if (shown && id !== undefined && String(id) !== shown) {
    throw new NoSheetError(
      'The page has changed since it was loaded. Reload it, then try again.',
    )
  }
  const view = at(page, 'tab_view')
  const content = at(view, 'wiki_tab', 'content')
  const text =
    typeof content === 'string'
      ? content.replaceAll(/\[\/?(?:ch|tab)\]/g, '').replaceAll('\r\n', '\n')
      : ''
  if (!text.trim()) {
    throw new NoSheetError(
      'There is no tab in text on this page. Open the page of a tab or of a ' +
        'song’s chords, then try again.',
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
  }
}
