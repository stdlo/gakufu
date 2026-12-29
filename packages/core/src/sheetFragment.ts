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
