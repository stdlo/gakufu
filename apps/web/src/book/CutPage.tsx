import type { Book, BookPage, Part } from '@gakufu/pages'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PagesWorker } from './drawing.ts'
import { PageCanvas } from './PageCanvas.tsx'

// One page of a book that is cut into its pieces. It is drawn while it is near
// what is in sight. What of it is in no piece is shaded.
export function CutPage(props: {
  worker: PagesWorker
  book: Book
  page: BookPage
  index: number
  // What of it is in the pieces.
  parts: Part[]
  // Whether the book has any piece yet.
  isCut: boolean
  // A press on it, by how far down the page it was.
  onPress: (y: number) => void
  onFailed: () => void
  children: ReactNode
}) {
  const { page, index, parts } = props
  const { frame, height } = page
  const row = useRef<HTMLLIElement>(null)
  const [width, setWidth] = useState<number>()

  useEffect(() => {
    const element = row.current
    if (!element) return
    const observer = new IntersectionObserver(
      ([entry]) =>
        setWidth(entry?.isIntersecting ? element.clientWidth : undefined),
      { rootMargin: '100% 0px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const box = { left: frame.left, right: frame.right, top: 0, bottom: height }
  const ratio = height / (frame.right - frame.left)
  const share = (y: number) => `${(y / height) * 100}%`
  // What is between the parts, from the page's top to its foot.
  const outside = [...parts, { top: height, bottom: height }].map(
    ({ top }, at) => ({ top: parts[at - 1]?.bottom ?? 0, bottom: top }),
  )
  return (
    <li ref={row} style={{ aspectRatio: 1 / ratio }}>
      <button
        className="face"
        aria-label={`Page ${index + 1}`}
        onClick={(event) => {
          const { top, height: high } =
            event.currentTarget.getBoundingClientRect()
          // From the keyboard it is the page's top, and the cut is moved then.
          const from = event.detail === 0 ? 0 : (event.clientY - top) / high
          props.onPress(from * height)
        }}
      >
        {width && (
          <PageCanvas
            worker={props.worker}
            book={props.book}
            page={page}
            box={box}
            at={{ left: 0, top: 0, width, height: width * ratio }}
            sharpness={window.devicePixelRatio}
            asItWas={page.asItWas === true}
            onFailed={props.onFailed}
          />
        )}
        {props.isCut &&
          outside
            .filter(({ top, bottom }) => bottom > top)
            .map(({ top, bottom }) => (
              <span
                key={top}
                className="outside"
                style={{ top: share(top), height: share(bottom - top) }}
              />
            ))}
      </button>
      {props.children}
    </li>
  )
}
