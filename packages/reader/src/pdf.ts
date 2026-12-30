// A PDF's pages as pictures, drawn by pdf.js on this thread, which is a
// worker's: pdf.js is given canvases that need no document.

import {
  getDocument,
  GlobalWorkerOptions,
  InvalidPDFException,
  PasswordException,
  type PageViewport,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs'
// What else of pdf.js a document is opened and looked through with.
export { OPS, PDFDataRangeTransport } from 'pdfjs-dist/legacy/build/pdf.mjs'
export type { PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { DocumentInitParameters } from 'pdfjs-dist/types/src/display/api.js'
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs?worker'
import { PDFJS, PDFJS_FONTS } from './files.ts'
import type { Word } from './words.ts'

// What homr itself draws a PDF at, in dots an inch. A PDF's own unit is
// 1/72 inch.
const DOTS_PER_INCH = 300
// The fonts notation programs draw the signs of music with. Type3 is a
// font of drawings, which abcm2ps makes its signs as.
const MUSIC_FONTS =
  /emmentaler|feta|aybabtu|bravura|leland|maestro|opus|petrucci|sonata|gonville|petaluma|musejazz|mscore|finale|november|inkpen|^type3$/i
// Text with a control character or one of no script, or with no letter or
// number that is not the hyphen between two syllables: a sign, not a word.
const SIGN = /[\p{Cc}\p{Co}]|^(?![-‐‑–—]+$)[^\p{L}\p{N}]+$/u
// A phone's browser gives no canvas of more pixels than this.
export const MOST_PIXELS = 16_000_000

export type PagePicture = {
  picture: Blob
  width: number
  height: number
  // The words the page holds as text, which a photo and a scan don't.
  words?: Word[]
}

export type Pdf = {
  pages: number
  // The page with this number, from 1, and the words it holds as text.
  draw: (page: number) => Promise<{ canvas: OffscreenCanvas; words: Word[] }>
}

// The canvases pdf.js asks for while it draws.
class Canvases {
  create(width: number, height: number) {
    const canvas = new OffscreenCanvas(width, height)
    return {
      canvas,
      context: canvas.getContext('2d', { willReadFrequently: true }),
    }
  }

  reset(drawing: { canvas: OffscreenCanvas }, width: number, height: number) {
    drawing.canvas.width = width
    drawing.canvas.height = height
  }

  destroy(drawing: { canvas: OffscreenCanvas | null; context: unknown }) {
    if (drawing.canvas) drawing.canvas.width = drawing.canvas.height = 0
    drawing.canvas = null
    drawing.context = null
  }
}

// pdf.js makes some colour effects with filters that need a document. A
// page of music is drawn the same without them.
class NoFilters {
  addFilter = () => 'none'
  addHCMFilter = () => 'none'
  addAlphaFilter = () => 'none'
  addLuminosityFilter = () => 'none'
  addKnockoutFilter = () => 'none'
  addHighlightHCMFilter = () => 'none'
  addSelectionHCMFilter = () => 'none'
  addSelectionFilter = () => 'none'
  createSelectionStyle = () => null
  destroy = () => undefined
}

// What of the file itself keeps a PDF from being opened, given what
// `openPdf` failed with, or nothing when the cause is another.
export function faultOf(error: unknown): 'locked' | 'damaged' | undefined {
  if (error instanceof PasswordException) return 'locked'
  return error instanceof InvalidPDFException ? 'damaged' : undefined
}

// Opens a PDF for whoever draws its pages on canvases of their own. It is
// given whole, or as what fetches each part of it when it is needed. `base`
// is the address of the app's `reader/`.
export function openDocument(
  source: Pick<
    DocumentInitParameters,
    | 'data'
    | 'range'
    | 'rangeChunkSize'
    | 'disableAutoFetch'
    | 'disableStream'
    | 'useWorkerFetch'
  >,
  base: string,
): Promise<PDFDocumentProxy> {
  // pdf.js takes the file apart in a worker of its own, which ends when
  // this one does.
  GlobalWorkerOptions.workerPort ??= new PdfWorker()
  return getDocument({
    ...source,
    wasmUrl: base + PDFJS,
    standardFontDataUrl: base + PDFJS_FONTS,
    CanvasFactory: Canvases,
    FilterFactory: NoFilters,
    // Letters are drawn from their outlines: a worker has no document to
    // load a PDF's fonts into.
    disableFontFace: true,
    // Whether its worker sends a picture in the PDF as a bitmap, or as its
    // numbers. The engine of an earlier Safari can lose a large bitmap on the
    // way, and takes far more memory for it. It is told by having no
    // `ImageDecoder`, without which the picture is the same either way.
    isOffscreenCanvasSupported: 'ImageDecoder' in globalThis,
    // The names of the fonts, by which the fonts of music are told.
    fontExtraProperties: true,
  }).promise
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

// Opens a PDF. `base` is the address of the app's `reader/`.
export async function openPdf(file: Uint8Array, base: string): Promise<Pdf> {
  const pdf = await openDocument({ data: file }, base)
  return {
    pages: pdf.numPages,
    async draw(number) {
      const page = await pdf.getPage(number)
      const inches = page.getViewport({ scale: 1 / 72 })
      const scale = Math.min(
        DOTS_PER_INCH,
        Math.sqrt(MOST_PIXELS / (inches.width * inches.height)),
      )
      const viewport = page.getViewport({ scale: scale / 72 })
      const canvas = new OffscreenCanvas(
        Math.round(viewport.width),
        Math.round(viewport.height),
      )
      await page.render({
        canvas: null,
        // pdf.js draws on any canvas with a 2D context, as it does under
        // Node; its types name only the document's.
        canvasContext: contextOf(canvas) as OffscreenCanvasRenderingContext2D &
          CanvasRenderingContext2D,
        viewport,
      }).promise
      const words = await wordsOn(page, viewport)
      page.cleanup()
      return { canvas, words }
    },
  }
}

// A page drawn on a canvas, as a file. The canvas is emptied: it is four
// times the size of the page's pixels, and would last until the browser next
// tidies up.
export async function pictureOf(
  canvas: OffscreenCanvas,
  options: ImageEncodeOptions,
): Promise<PagePicture> {
  const { width, height } = canvas
  const picture = await canvas.convertToBlob(options)
  canvas.width = canvas.height = 0
  return { picture, width, height }
}

export function contextOf(
  canvas: OffscreenCanvas,
): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The browser gave no canvas to draw on')
  return context
}
