// Reads the music of pages, on the thread this is called on, which is a
// worker's.

import { startHomr } from './homr.ts'
import type { PageRead } from './layout.ts'
import type { PagePicture } from './pdf.ts'

export { NotFetched } from './fetched.ts'

// Where a page is among the pages to be read: which piece it is of, counted
// from 0, and its number in the piece, of so many.
type Place = { piece: number; page: number; of: number }

export type ReadProgress =
  // What reads music is being fetched and started: how much of the fetching
  // is done, from 0 to 1. A part of it is fetched before the staves are found,
  // and the rest after.
  | { kind: 'fetching'; share: number }
  // The page whose staves are being found. Every page of every piece is taken
  // through this before the first is read.
  | ({ kind: 'finding' } & Place)
  // The page that is being read, and how many of its staves are read.
  | ({ kind: 'reading'; staves: number } & Place)

export type ReadPages = {
  musicXml: string
  // Each page that was read, in order: the picture the music was read
  // from, and what homr says of where its measures are on it.
  pages: (PagePicture & PageRead)[]
}

// The pieces that are to be read, each its pages in order.
export type ToRead = {
  pieces: PagePicture[][]
  // What plays the parts of one staff, by its name in MusicXML, where that
  // was asked. homr calls each a voice.
  oneStaffPart?: string
  // The address of the app's `reader/`.
  base: string
}

export type ReadHandlers = {
  onProgress: (progress: ReadProgress) => void
  // A piece is read, or has no music that could be found.
  onRead: (piece: number, read: ReadPages | undefined) => void
}

// Reads each piece by itself, as a score of its own.
export async function readPieces(
  { pieces, oneStaffPart, base }: ToRead,
  { onProgress, onRead }: ReadHandlers,
): Promise<void> {
  onProgress({ kind: 'fetching', share: 0 })
  let reading = { piece: 0, page: 0, of: 0, staves: 0 }
  let fetched = 0
  const homr = await startHomr(base, {
    onFetched: (share) => {
      fetched = share
      onProgress({ kind: 'fetching', share })
    },
    onStaff: () => {
      reading = { ...reading, staves: reading.staves + 1 }
      onProgress({ kind: 'reading', ...reading })
    },
  })

  const found: { page: PagePicture; hasStaves: boolean }[][] = []
  for (const [piece, pages] of pieces.entries()) {
    const foundIn: { page: PagePicture; hasStaves: boolean }[] = []
    for (const [index, page] of pages.entries()) {
      const place = { piece, page: index + 1, of: pages.length }
      onProgress({ kind: 'finding', ...place })
      const picture = new Uint8Array(await page.picture.arrayBuffer())
      const kind = page.picture.type === 'image/png' ? 'png' : 'jpg'
      foundIn.push({ page, hasStaves: homr.findStaves(picture, kind) })
    }
    found.push(foundIn)
  }
  if (found.flat().some(({ hasStaves }) => hasStaves)) {
    onProgress({ kind: 'fetching', share: fetched })
    await homr.startReading()
  }

  for (const [piece, foundIn] of found.entries()) {
    if (!foundIn.some(({ hasStaves }) => hasStaves)) {
      onRead(piece, undefined)
      continue
    }
    const pages = foundIn.map(({ page, hasStaves }, index) => {
      if (!hasStaves) return { ...page, reading: { systems: [], measures: [] } }
      reading = { piece, page: index + 1, of: foundIn.length, staves: 0 }
      onProgress({ kind: 'reading', ...reading })
      return { ...page, reading: homr.readPage() }
    })
    onRead(piece, { musicXml: homr.takeScore(oneStaffPart), pages })
    // The browser takes back what a reading no longer holds only between two
    // turns of the worker, and each piece left it some 15 MB more.
    await new Promise((resolve) => setTimeout(resolve))
  }
}
