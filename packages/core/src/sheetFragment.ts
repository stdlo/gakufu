// The way a tab's page writes a tab or a chord sheet in the fragment of
// Gakufu's address: `#/sheet/1/<data>/<check>`. The data is the sheet's JSON,
// compressed. This is apart from the reading of it, so that the script on the
// tab's page has nothing of Gakufu in it but this.

import { checkOf, toBase64Url } from './fragment.ts'

// What a tab's page shows. A text is empty, and the capo 0, where the page
// says nothing of it.
export type SheetOnPage = {
  text: string
  title: string
  artist: string
  capo: number
  tuning: string
  key: string
  // The fret of each string, the lowest string first, and null for one that
  // is not played.
  shapes: { name: string; frets: (number | null)[] }[]
  // Null for a pattern on the page that can't be read.
  strums: (StrumOnPage | null)[]
}

// A strum pattern as the page's data has it.
export type StrumOnPage = {
  // What of the song it is for, as "Whole song" or "Intro, Verse", or empty.
  part: string
  // Quarter notes a minute, or 0 where the page says nothing of it.
  tempo: number
  // The note each step is, as part of a whole note: 8 for eighths and 16 for
  // sixteenths. Three steps of triplets last as long as two others.
  division: number
  triplets: boolean
  // What is struck at each step, by the site's own number for it. They are
  // kept as they are, for Gakufu to tell what each is.
  codes: number[]
}

// A tab's text without the marks that the site has round its chords and its
// rows of strings.
export function withoutSiteMarks(text: string): string {
  return text.replaceAll(/\[\/?(?:ch|tab)\]/g, '')
}

export const SHEET_START = '#/sheet/'
// The way the rest of the fragment is written. Another way gets another
// number, so that each is told from the others.
export const SHEET_VERSION = 1

// The fragment for a sheet, given its JSON compressed as RFC 1951 has it.
export function sheetFragment(compressed: Uint8Array): string {
  const data = toBase64Url(compressed)
  return `${SHEET_START}${SHEET_VERSION}/${data}/${checkOf(data)}`
}
