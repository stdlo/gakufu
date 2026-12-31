// The pages of a book's PDF, drawn under Node as the app draws them: a scan
// cleaned and held straight, and print as it is.

import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { cleanedPage } from '@gakufu/pages/clean'
import { inkOf, lightOf, printedPage } from '@gakufu/pages/lines'
import { lookAt, wordsOn } from '@gakufu/reader/pdfPage'
import { signsOn, type Signs } from '@gakufu/reader/signs'
import type { Word } from '@gakufu/reader/words'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

export type Gray = ReturnType<typeof lightOf>

export type DrawnPage = {
  picture: Gray
  // The words it holds as text, which a scan doesn't.
  words: Word[]
  // What a notation program drew on it, measured in points, and how many of the
  // picture's pixels are one. A scan has none of that.
  engraved?: { signs: Signs; scale: number }
}

export type BookPages = {
  count: number
  // The page with this number, from 1.
  draw: (number: number) => Promise<DrawnPage>
  close: () => Promise<void>
}

const PDFJS = dirname(
  createRequire(import.meta.url).resolve('pdfjs-dist/package.json'),
)

export async function openBookPages(file: string): Promise<BookPages> {
  const opening = getDocument({
    data: new Uint8Array(await readFile(file)),
    wasmUrl: `${PDFJS}/wasm/`,
    standardFontDataUrl: `${PDFJS}/standard_fonts/`,
    // The names of the fonts, by which the fonts of music are told.
    fontExtraProperties: true,
    verbosity: 0,
  })
  const pdf = await opening.promise
  return {
    count: pdf.numPages,
    async draw(number) {
      const page = await pdf.getPage(number)
      const { width, height, isPicture } = await lookAt(page)
      const scale = width / page.getViewport({ scale: 1 }).width
      const viewport = page.getViewport({ scale })
      const canvas = createCanvas(width, height)
      const context = canvas.getContext('2d')
      context.fillStyle = '#fff'
      context.fillRect(0, 0, width, height)
      // pdf.js takes a canvas that a package gives it under Node, and its types
      // name only the document's.
      const canvasContext: object = context
      await page.render({
        canvas: null,
        canvasContext: canvasContext as CanvasRenderingContext2D,
        viewport,
      }).promise
      const { data } = context.getImageData(0, 0, width, height)
      const came = { width, height, data }
      const cleaned = isPicture ? cleanedPage(came) : undefined
      // The words of a page that was held straight no longer stand as they did.
      const drawn = cleaned
        ? { picture: cleaned.picture, words: [] }
        : { picture: lightOf(came), words: await wordsOn(page, viewport) }
      const engraved = isPicture
        ? undefined
        : { signs: await signsOn(page), scale }
      page.cleanup()
      return { ...drawn, ...(engraved && { engraved }) }
    },
    close: () => opening.destroy(),
  }
}

// A page's lines of music and where it can be cut, with its size.
export function linesOf({ width, height, data }: Gray) {
  return { width, height, ...printedPage(inkOf({ width, height, data })) }
}

// How much smaller a page is made to be read a second time. A model that reads
// the same picture again says the same again, and one that is unsure of a sign
// often reads it otherwise in this one.
const SMALLER = 0.87

// The picture made smaller, each of its pixels the mean of those it covers.
export function madeSmaller({ width, height, data }: Gray): Gray {
  const size = {
    width: Math.floor(width * SMALLER),
    height: Math.floor(height * SMALLER),
  }
  const small = new Uint8Array(size.width * size.height)
  const under = (at: number) =>
    [Math.floor(at / SMALLER), Math.ceil((at + 1) / SMALLER)] as const
  for (let y = 0; y < size.height; y += 1) {
    const [top, bottom] = under(y)
    for (let x = 0; x < size.width; x += 1) {
      const [left, right] = under(x)
      let sum = 0
      for (let row = top; row < bottom; row += 1) {
        for (let column = left; column < right; column += 1) {
          sum += data[row * width + column] ?? 0
        }
      }
      small[y * size.width + x] = sum / ((bottom - top) * (right - left))
    }
  }
  return { ...size, data: small }
}
