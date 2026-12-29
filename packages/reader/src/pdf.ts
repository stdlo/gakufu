// A PDF's pages as pictures, drawn by pdf.js on this thread, which is a
// worker's: pdf.js is given canvases that need no document.

import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import PdfWorker from 'pdfjs-dist/build/pdf.worker.mjs?worker'
import { PDFJS } from './files.ts'

// What homr itself draws a PDF at, in dots an inch. A PDF's own unit is
// 1/72 inch.
const DOTS_PER_INCH = 300
// A phone's browser gives no canvas of more pixels than this.
export const MOST_PIXELS = 16_000_000

export type PagePicture = { picture: Blob; width: number; height: number }

export type Pdf = {
  pages: number
  // The page with this number, from 1, as a PNG.
  draw: (page: number) => Promise<PagePicture>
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

// Opens a PDF. `base` is the address of the app's `reader/`.
export async function openPdf(file: Uint8Array, base: string): Promise<Pdf> {
  // pdf.js takes the file apart in a worker of its own, which ends when
  // this one does.
  GlobalWorkerOptions.workerPort ??= new PdfWorker()
  const pdf = await getDocument({
    data: file,
    wasmUrl: base + PDFJS,
    CanvasFactory: Canvases,
    FilterFactory: NoFilters,
    // Letters are drawn from their outlines: a worker has no document to
    // load a PDF's fonts into.
    disableFontFace: true,
  }).promise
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
      page.cleanup()
      return {
        picture: await canvas.convertToBlob({ type: 'image/png' }),
        width: canvas.width,
        height: canvas.height,
      }
    },
  }
}

export function contextOf(
  canvas: OffscreenCanvas,
): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The browser gave no canvas to draw on')
  return context
}
