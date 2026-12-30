// What the tests of a book that is cut into its pieces share: pages of music
// drawn for them, and what stands in for the reader.

import type { Page } from 'playwright'
import { newContext } from './app.ts'

// How far apart the lines of a drawn staff are, and the size of its page.
const UNIT = 10
const WIDTH = 850
const HEIGHT = 1100

export type DrawnLine = {
  // Where its top staff begins.
  top: number
  staves?: number
  // Whether it ends in the thin and thick bar line of a piece's end.
  isLast?: boolean
  // What is printed over its start.
  name?: string
}

function lineOf({ top, staves = 1, isLast = false, name = '' }: DrawnLine) {
  const box = (x: number, y: number, width: number, height: number) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}"/>`
  const bottom = top + (staves - 1) * 90 + 4 * UNIT
  const staffLines = Array.from({ length: staves * 5 }, (_, line) =>
    box(80, top + Math.floor(line / 5) * 90 + (line % 5) * UNIT, 690, 2),
  )
  // Every staff begins with the same sign, which is how a page says which way up
  // it is.
  const signs = Array.from({ length: staves }, (_, staff) => {
    const [x, y] = [92, top + staff * 90]
    return `<path d="M${x} ${y + 40}V${y - 8}h14v20h-14" fill="none" stroke="black" stroke-width="4"/>`
  })
  const bars = isLast
    ? box(757, top, 2, bottom - top) + box(764, top, 6, bottom - top)
    : box(768, top, 2, bottom - top)
  return (
    `${staffLines.join('')}${signs.join('')}${box(80, top, 2, bottom - top)}${bars}` +
    `<text x="80" y="${top - 18}" font-size="26">${name}</text>`
  )
}

// Pages of music as photos of them.
export async function photosOf(pages: DrawnLine[][]) {
  const context = await newContext({
    viewport: { width: WIDTH, height: HEIGHT },
  })
  const page = await context.newPage()
  const photos = []
  for (const [index, lines] of pages.entries()) {
    await page.setContent(
      `<body style="margin:0"><svg width="${WIDTH}" height="${HEIGHT}">` +
        `<rect width="100%" height="100%" fill="#f6f4ee"/>` +
        `${lines.map(lineOf).join('')}</svg>`,
    )
    photos.push({
      name: `Studies ${index + 1}.png`,
      mimeType: 'image/png',
      buffer: await page.screenshot(),
    })
  }
  await context.close()
  return photos
}

// Three pieces on two pages: the first of two lines of two staves, the second
// of three lines of one, the last of them over the page, and the third of one.
export const BOOK: DrawnLine[][] = [
  [
    { top: 120, staves: 2, name: 'No. 1' },
    { top: 340, staves: 2, isLast: true },
    { top: 600, name: 'No. 2' },
    { top: 760 },
  ],
  [
    { top: 120, isLast: true },
    { top: 320, name: 'No. 3', isLast: true },
  ],
]

type StandIn = {
  // The heights of the pages of each piece it was asked to read, by request.
  asked: number[][][]
  breaksAt: number | undefined
  waits: boolean
}
declare global {
  interface Window {
    standInReader: StandIn
  }
}

type Sent = {
  pieces: { width: number; height: number; picture: Blob }[][]
  oneStaffPart?: string
}

// Stands in for what reads the music, and leaves the drawing of the pages as
// it is. It reads a measure on each page of each piece. The page says with
// `standInReader` which of the pieces it was sent it is to break at, and whether it
// is to wait before each until it is told `next`.
export function standInForReader(): void {
  const Real = Worker
  const standIn: StandIn = { asked: [], breaksAt: undefined, waits: false }
  window.standInReader = standIn

  function readOf({ pieces, oneStaffPart }: Sent, piece: number) {
    const pages = pieces[piece] ?? []
    const measures = pages.map(
      (_, index) =>
        `<measure number="${index + 1}">` +
        '<attributes><divisions>1</divisions></attributes>' +
        '<note><rest/><duration>4</duration></note></measure>',
    )
    const musicXml =
      '<score-partwise><part-list><score-part id="P1"><part-name>' +
      `${oneStaffPart ?? 'Voice'}</part-name></score-part></part-list>` +
      `<part id="P1">${measures.join('')}</part></score-partwise>`
    return {
      musicXml,
      pages: pages.map((page) => {
        const { width: right, height: bottom } = page
        // What is unsure is checked against the page, which is shown for it.
        const at = { x: right / 2, y: bottom / 2, probability: 0.5 }
        const unsure = { part: 0, staff: 1, start: 0, ...at }
        const staff = { left: 0, top: 0, right, bottom, unit: 10 }
        const reading = {
          systems: [[{ ...staff, bar_lines: [right] }]],
          measures: [{ new_system: true, notes: [unsure] }],
        }
        return { ...page, reading }
      }),
    }
  }

  class Reader extends EventTarget {
    private isEnded = false

    postMessage(sent: Sent): void {
      standIn.asked.push(
        sent.pieces.map((pages) => pages.map(({ height }) => height)),
      )
      void this.read(sent)
    }

    terminate(): void {
      this.isEnded = true
    }

    private tell(data: unknown): void {
      if (this.isEnded) return
      this.dispatchEvent(new MessageEvent('message', { data }))
    }

    private async read(sent: Sent): Promise<void> {
      for (const piece of sent.pieces.keys()) {
        this.tell({ kind: 'reading', piece, page: 1, of: 1, staves: 0 })
        if (standIn.waits) {
          await new Promise((next) =>
            window.addEventListener('next', next, { once: true }),
          )
        }
        if (standIn.breaksAt === piece) {
          standIn.breaksAt = undefined
          this.tell({ kind: 'failed' })
          return
        }
        this.tell({ kind: 'read', piece, read: readOf(sent, piece) })
      }
      this.tell({ kind: 'finished' })
    }
  }

  Object.assign(window, {
    Worker: function start(url: string | URL, options?: WorkerOptions) {
      return String(url).includes('readPages')
        ? new Reader()
        : new Real(url, options)
    },
  })
}

// The names the pieces have on the page, in their order.
export function names(page: Page): Promise<string[]> {
  return page
    .getByLabel('Number or name')
    .evaluateAll((fields) =>
      fields.map((field) =>
        field instanceof HTMLInputElement ? field.value : '',
      ),
    )
}
