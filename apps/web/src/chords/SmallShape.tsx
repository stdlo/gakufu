import type { HandPlace } from '@gakufu/theory'
import { memo } from 'react'

const STRING_GAP = 8
const FRET_GAP = 10
// Room for the number of the first fret, and as much on the other side.
const SIDE = 12
const TOP = 10
const BOTTOM = 3
const DOT = 3.2
const ROWS = 4

// The places as a player reads them, lowest string first: "x 0 2 2 1 0", or
// with a melody’s frets on one string together, "x x x 0 1-3 0".
export function shapeText(places: HandPlace[], strings: number): string {
  return Array.from({ length: strings }, (_, index) => {
    const onString = places.filter(({ string }) => string === strings - index)
    return onString.map(({ fret }) => fret).join('-') || 'x'
  }).join(' ')
}

// A shape as a small chord box, lowest string on the left: dots for fingers,
// o for an open string that sounds, and in a chord x for one that doesn't.
export const SmallShape = memo(function SmallShape(props: {
  places: HandPlace[]
  strings: number
  isChord: boolean
}) {
  const { places, strings, isChord } = props
  const pressed = places.filter(({ fret }) => fret > 0)
  const frets = pressed.map(({ fret }) => fret)
  const highest = Math.max(0, ...frets)
  const first = highest > ROWS ? Math.min(...frets) : 1
  const rows = Math.max(ROWS, highest - first + 1)
  const right = SIDE + STRING_GAP * (strings - 1)
  const bottom = TOP + FRET_GAP * rows
  const stringX = (string: number) => SIDE + STRING_GAP * (strings - string)
  const fretY = (fret: number) => TOP + FRET_GAP * (fret - first + 0.5)
  return (
    <svg
      className="small-shape"
      width={right + SIDE}
      height={bottom + BOTTOM}
      aria-hidden="true"
    >
      {Array.from({ length: rows + 1 }, (_, row) => (
        <line
          key={row}
          className={row === 0 && first === 1 ? 'nut' : undefined}
          x1={SIDE}
          x2={right}
          y1={TOP + FRET_GAP * row}
          y2={TOP + FRET_GAP * row}
        />
      ))}
      {first > 1 && (
        <text x={SIDE - 8} y={fretY(first)}>
          {first}
        </text>
      )}
      {Array.from({ length: strings }, (_, index) => {
        const string = index + 1
        const x = stringX(string)
        const onString = places.filter((place) => place.string === string)
        const isOpen = onString.some(({ fret }) => fret === 0)
        return (
          <g key={string}>
            <line x1={x} x2={x} y1={TOP} y2={bottom} />
            {isOpen && <circle className="open" cx={x} cy={TOP - 5} r="2.4" />}
            {isChord && onString.length === 0 && (
              <path d={`M${x - 2} ${TOP - 7}l4 4m0 -4l-4 4`} />
            )}
          </g>
        )
      })}
      {pressed.map(({ string, fret }) => (
        <circle
          key={`${string} ${fret}`}
          cx={stringX(string)}
          cy={fretY(fret)}
          r={DOT}
        />
      ))}
    </svg>
  )
})
