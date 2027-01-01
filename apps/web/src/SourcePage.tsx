import type { MeasureBox, PageLayout } from '@gakufu/omr-client'
import type { CSSProperties, ReactNode } from 'react'

// How a measure is shown on its page.
export type OnPage = {
  className?: string | undefined
  title?: string | undefined
  holds?: ReactNode
}

function percent(part: number, whole: number): string {
  return `${(part / whole) * 100}%`
}

// One of the pages a score was read from, with a place over each measure that was
// read there.
export function SourcePage(props: {
  page: PageLayout
  url: string | undefined
  // The page's number, counted from 1.
  number: number
  shows: (box: MeasureBox) => OnPage
  onPress?: (recognized: number) => void
  // Its size and place, where it is not as wide as what it stands in.
  style?: CSSProperties
}) {
  const { page } = props
  return (
    <div
      className="source-page"
      style={{ aspectRatio: `${page.width} / ${page.height}`, ...props.style }}
    >
      <img src={props.url} alt={`Original page ${props.number}`} />
      {page.measures.map((box) => {
        const { className, title, holds } = props.shows(box)
        return (
          <div
            key={box.measure}
            data-measure={box.measure}
            className={className}
            aria-description={title}
            style={{
              left: percent(box.left, page.width),
              top: percent(box.top, page.height),
              width: percent(box.right - box.left, page.width),
              height: percent(box.bottom - box.top, page.height),
            }}
            onClick={() => props.onPress?.(box.measure)}
          >
            {holds}
          </div>
        )
      })}
    </div>
  )
}
