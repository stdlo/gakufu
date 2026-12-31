// What a page of a PDF is, told without drawing it: a scan or print, how large
// a picture of it is wanted, and the words it holds as text.

import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type {
  PageViewport,
  PDFPageProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { Word } from './words.ts'

// A page as a picture.
export type PagePicture = {
  picture: Blob
  width: number
  height: number
  // The words the page holds as text, which a photo and a scan don't.
  words?: Word[]
}

// The six numbers of a flat change of place, as a canvas takes them.
export type Change = [number, number, number, number, number, number]

// How a page came: its size in pixels, and whether it is a scan or a photo,
// and not print from a program.
export type Came = { width: number; height: number; isPicture: boolean }

// A phone's browser gives no canvas of more pixels than this.
export const MOST_PIXELS = 16_000_000

// No page is cleaned with more pixels than this, which is a sheet of A4 at 300
// dots an inch: it takes ten times as many bytes for a moment.
export const MOST_CLEANED = 9_000_000
// A scan is taken at the resolution it has, between these, in dots an inch.
const LEAST_DOTS = 200
const MOST_DOTS = 300
// A page of a PDF is a scan when pictures cover this much of it.
const COVERED = 0.5

// The fonts notation programs draw the signs of music with. Type3 is a
// font of drawings, which abcm2ps makes its signs as.
const MUSIC_FONTS =
  /emmentaler|feta|aybabtu|bravura|leland|maestro|opus|petrucci|sonata|gonville|petaluma|musejazz|mscore|finale|november|inkpen|^type3$/i
// Text with a control character or one of no script, or with no letter or
// number that is not the hyphen between two syllables: a sign, not a word.
const SIGN = /[\p{Cc}\p{Co}]|^(?![-‐‑–—]+$)[^\p{L}\p{N}]+$/u

function multiplied(one: Change, other: Change): Change {
  const [a, b, c, d, e, f] = one
  const [g, h, i, j, k, l] = other
  return [
    a * g + c * h,
    b * g + d * h,
    a * i + c * j,
    b * i + d * j,
    a * k + c * l + e,
    b * k + d * l + f,
  ]
}

function isChange(value: unknown): value is Change {
  return (
    Array.isArray(value) &&
    value.length === 6 &&
    value.every((one) => typeof one === 'number')
  )
}

// How many pixels wide a picture that a PDF draws is, from what the drawing of
// it is given: its name and size, or the picture itself.
function widthOf(given: unknown[]): number {
  const [first, second] = given
  if (typeof second === 'number') return second
  return typeof first === 'object' &&
    first !== null &&
    'width' in first &&
    typeof first.width === 'number'
    ? first.width
    : 0
}

const PICTURES = [
  OPS.paintImageXObject,
  OPS.paintInlineImageXObject,
  OPS.paintImageMaskXObject,
]

// How much of a page is covered by pictures, and the most dots an inch any of
// them has. Each is drawn on a square of one unit that the changes of place
// before it have made as large as it is on the page.
async function picturesOn(
  page: PDFPageProxy,
): Promise<{ covered: number; dots: number }> {
  const { fnArray, argsArray } = await page.getOperatorList()
  const [left = 0, bottom = 0, right = 0, top = 0] = page.view
  const all = (right - left) * (top - bottom)
  let now: Change = [1, 0, 0, 1, 0, 0]
  const before: Change[] = []
  let covered = 0
  let dots = 0
  for (const [at, what] of fnArray.entries()) {
    const given: unknown[] = argsArray[at] ?? []
    if (what === OPS.save || what === OPS.paintFormXObjectBegin) {
      before.push(now)
    }
    if (what === OPS.restore || what === OPS.paintFormXObjectEnd) {
      now = before.pop() ?? now
    }
    const change = what === OPS.paintFormXObjectBegin ? given[0] : given
    const moves = what === OPS.transform || what === OPS.paintFormXObjectBegin
    if (moves && isChange(change)) now = multiplied(now, change)
    if (!PICTURES.includes(what)) continue
    const [a, b, c, d] = now
    covered += Math.abs(a * d - b * c) / all
    dots = Math.max(dots, widthOf(given) / (Math.hypot(a, b) / 72))
  }
  return { covered, dots }
}

// How large a picture of a page is to be, and whether the page came as one.
export async function lookAt(page: PDFPageProxy): Promise<Came> {
  const inches = page.getViewport({ scale: 1 / 72 })
  const { covered, dots } = await picturesOn(page)
  const isPicture = covered >= COVERED
  const wanted = isPicture
    ? Math.min(MOST_DOTS, Math.max(LEAST_DOTS, dots))
    : MOST_DOTS
  const most = isPicture ? MOST_CLEANED : MOST_PIXELS
  const scale = Math.min(
    wanted,
    Math.sqrt(most / (inches.width * inches.height)),
  )
  return {
    width: Math.round(inches.width * scale),
    height: Math.round(inches.height * scale),
    isPicture,
  }
}

// The words a page holds as text, by where they are in a viewport of it. It is
// asked for once the page is drawn, which brings its fonts, told by their names.
export async function wordsOn(
  page: PDFPageProxy,
  viewport: PageViewport,
): Promise<Word[]> {
  const text = await page.getTextContent()
  return text.items.flatMap((item): Word[] => {
    // Words that stand upright, which marked content and turned text
    // are not.
    if (!('str' in item) || item.str.trim() === '') return []
    const [across, up, , , x, y] = item.transform
    if (up !== 0 || across <= 0) return []
    // A notation program draws notes and clefs as the letters of a
    // font of its own, which are no words.
    const font: { name?: string } | undefined = page.commonObjs.has(
      item.fontName,
    )
      ? page.commonObjs.get(item.fontName)
      : undefined
    if (MUSIC_FONTS.test(font?.name ?? '') || SIGN.test(item.str.trim())) {
      return []
    }
    const [left, baseline] = viewport.convertToViewportPoint(x, y)
    return [
      {
        text: item.str,
        left,
        right: left + item.width * viewport.scale,
        baseline,
        size: item.height * viewport.scale,
      },
    ]
  })
}
