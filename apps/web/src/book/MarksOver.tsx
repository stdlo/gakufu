import {
  INK_COLOURS,
  pathThrough,
  placesOn,
  pointsOf,
  type Ink,
  type Places,
  type Stroke,
} from '@gakufu/pages'
import { memo, useMemo, type Ref } from 'react'
import type { Sheet } from './useWriting.ts'

const Line = memo(function Line(props: {
  stroke: Stroke
  places: Places
  shade: 'light' | 'dark'
}) {
  const { stroke, places, shade } = props
  return (
    <path
      d={pathThrough(pointsOf(stroke, places))}
      stroke={INK_COLOURS[stroke.ink][shade]}
      strokeWidth={stroke.width * places.width}
    />
  )
})

// What is written on some of a page, over it, in the page's own pixels, so that
// it is as sharp at any size.
export function MarksOver(props: {
  sheet: Sheet
  strokes: readonly Stroke[]
  erased: ReadonlySet<number>
  // Whether the page under it is light or dark.
  shade: 'light' | 'dark'
  // For the page that can be written on: with which ink, and the element that
  // shows the line while it is written.
  writing?: { ink: Ink; line: Ref<SVGPathElement> }
}) {
  const { sheet, strokes, erased, shade, writing } = props
  const { at, box, page, isAsItWas } = sheet
  const places = useMemo(() => placesOn(page, isAsItWas), [page, isAsItWas])
  const size = [box.right - box.left, box.bottom - box.top]
  return (
    <svg
      className="marks"
      viewBox={[box.left, box.top, ...size].join(' ')}
      preserveAspectRatio="none"
      style={{
        left: at.left,
        top: at.top,
        width: at.width,
        height: at.height,
      }}
    >
      {strokes
        .filter(({ id }) => !erased.has(id))
        .map((stroke) => (
          <Line key={stroke.id} stroke={stroke} places={places} shade={shade} />
        ))}
      {writing && (
        <path ref={writing.line} stroke={INK_COLOURS[writing.ink][shade]} />
      )}
    </svg>
  )
}
