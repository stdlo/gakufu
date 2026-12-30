import type { BookPage, Box } from '@gakufu/pages'
import { useEffect, useRef } from 'react'
import type { DrawnBook, PagesWorker } from './drawing.ts'

// Some of a page, drawn as sharp as the screen is, where it stands. Until it
// is drawn anew it shows what it showed.
export function PageCanvas(props: {
  worker: PagesWorker
  book: DrawnBook
  page: BookPage
  box: Box
  // Where it stands and how large it is, in CSS pixels.
  at: { left: number; top: number; width: number; height: number }
  // How many of the picture's pixels go to one of these.
  sharpness: number
  asItWas: boolean
  // Counts how often it was tried anew, for a page that was not here.
  tries?: number
  onFailed: (why: unknown) => void
}) {
  const { worker, page, at, sharpness, asItWas, tries } = props
  const { id, from, original, isBrought, packs } = props.book
  const { left, top, right, bottom } = props.box
  const width = Math.max(1, Math.round(at.width * sharpness))
  const height = Math.max(1, Math.round(at.height * sharpness))
  const canvas = useRef<HTMLCanvasElement>(null)
  const onFailed = useRef(props.onFailed)
  useEffect(() => {
    onFailed.current = props.onFailed
  })

  useEffect(() => {
    const stopped = new AbortController()
    const book = { id, from, original, isBrought, packs }
    const box = { left, top, right, bottom }
    worker
      .draw(book, { page, box, width, height, asItWas }, stopped.signal)
      .then(
        (picture) => {
          const element = canvas.current
          if (!element) return picture.close()
          element.width = width
          element.height = height
          element.getContext('bitmaprenderer')?.transferFromImageBitmap(picture)
          element.dataset.drawn = ''
        },
        (error: unknown) => {
          if (!stopped.signal.aborted) onFailed.current(error)
        },
      )
    return () => stopped.abort()
  }, [
    worker,
    id,
    from,
    original,
    isBrought,
    packs,
    tries,
    page,
    left,
    top,
    right,
    bottom,
    width,
    height,
    asItWas,
  ])

  // Safari keeps the memory of a canvas that is gone until it next tidies up,
  // unless the canvas is made empty first.
  useEffect(() => {
    const element = canvas.current
    return () => {
      if (element) element.width = element.height = 0
    }
  }, [])

  return (
    <div
      className="drawing"
      style={{
        left: at.left,
        top: at.top,
        width: at.width,
        height: at.height,
      }}
    >
      <canvas ref={canvas} data-as-it-was={asItWas || undefined} />
    </div>
  )
}
