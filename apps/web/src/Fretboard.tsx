import type { TabPosition } from '@gakufu/core'
import { useEffect, useRef } from 'react'
import { pressedBy } from './pointer.ts'

// The neck is drawn to the twelfth fret, or as far as the highest note.
const FRETS = 12
const INLAYS = [3, 5, 7, 9, 12]

type Size = {
  // How far the nut is from the left edge.
  nut: number
  // How wide the place to press an open string is, left of the nut.
  openWidth: number
  fretWidth: number
  stringGap: number
  // How far the highest string is from the top edge.
  top: number
  // The radius of a note's dot.
  dot: number
}

// Drawn as wide as the panel, to see it all at once.
const WHOLE: Size = {
  nut: 30,
  openWidth: 14,
  fretWidth: 24,
  stringGap: 19,
  top: 14,
  dot: 7.5,
}
// Drawn at this size in pixels, whatever the panel's width: every place on a
// string is as large as a fingertip, and the rest of the neck is slid to.
const FOR_FINGERS: Size = {
  nut: 64,
  openWidth: 44,
  fretWidth: 44,
  stringGap: 44,
  top: 22,
  dot: 13,
}

const NOTE_NAMES = [
  'C',
  'C♯',
  'D',
  'E♭',
  'E',
  'F',
  'F♯',
  'G',
  'A♭',
  'A',
  'B♭',
  'B',
]

// A guitar's neck seen as tablature is written: the highest string on
// top, the nut on the left. It shows where the selected notes are
// fingered, and a click on a string at a fret asks for that note. On a touch
// screen it is larger while notes can be asked for.
export function Fretboard(props: {
  // The open strings as MIDI notes, lowest first.
  tuning: number[]
  capo: number
  positions: TabPosition[]
  onPick: ((position: TabPosition) => void) | undefined
}) {
  const { tuning, capo, positions, onPick } = props
  const isForFingers = onPick !== undefined && pressedBy() === 'touch'
  const { nut, openWidth, fretWidth, stringGap, top, dot } = isForFingers
    ? FOR_FINGERS
    : WHOLE
  const fretX = (fret: number) => nut + fret * fretWidth
  const strings = tuning.length
  const height = top * 2 + (strings - 1) * stringGap
  const stringY = (string: number) => top + (string - 1) * stringGap
  // A fret is counted from the capo, and drawn where it is on the neck.
  const frets = Math.max(FRETS, ...positions.map((p) => p.fret + capo))
  const heldAt = (string: number, place: number) =>
    positions.find((p) => p.string === string && p.fret + capo === place)
  const width = fretX(frets) + 8

  // The selected notes are slid into sight when they are out of it.
  const sliding = useRef<HTMLDivElement>(null)
  const places = positions.map(({ fret }) => fret + capo)
  const lowest = nut + (Math.min(...places) - 1) * fretWidth
  const highest = nut + Math.max(...places) * fretWidth
  useEffect(() => {
    const box = sliding.current
    if (!box || !Number.isFinite(lowest)) return
    const isInSight =
      lowest >= box.scrollLeft && highest <= box.scrollLeft + box.clientWidth
    if (!isInSight) box.scrollLeft = lowest
  }, [lowest, highest])

  return (
    <div
      className={isForFingers ? 'neck-slide for-fingers' : 'neck-slide'}
      ref={sliding}
    >
      <svg
        className="fretboard"
        viewBox={`0 0 ${width} ${height}`}
        width={isForFingers ? width : undefined}
        role="img"
        aria-label={
          positions.length > 0
            ? 'Fretboard: ' +
              positions
                .map((p) => `string ${p.string} fret ${p.fret}`)
                .join(', ')
            : 'Fretboard: nothing selected'
        }
      >
        {INLAYS.filter((fret) => fret <= frets).map((fret) => (
          <circle
            key={fret}
            className="inlay"
            cx={fretX(fret) - fretWidth / 2}
            cy={height / 2}
            r="3"
          />
        ))}
        {Array.from({ length: frets + 1 }, (_, fret) => (
          <line
            key={fret}
            className={fret === 0 ? 'nut' : 'fret'}
            x1={fretX(fret)}
            x2={fretX(fret)}
            y1={stringY(1)}
            y2={stringY(strings)}
          />
        ))}
        {capo > 0 && (
          <rect
            className="capo"
            x={fretX(capo) - fretWidth / 2 - 3}
            y={stringY(1) - 5}
            width="6"
            height={(strings - 1) * stringGap + 10}
            rx="3"
          />
        )}
        {Array.from({ length: strings }, (_, index) => {
          const string = index + 1
          const open = tuning[strings - string] ?? 0
          return (
            <g key={string}>
              <line
                className="string"
                x1={nut}
                x2={fretX(frets)}
                y1={stringY(string)}
                y2={stringY(string)}
              />
              <text className="open" x="4" y={stringY(string) + 4}>
                {NOTE_NAMES[open % 12]}
              </text>
              {Array.from({ length: frets + 1 }, (_, place) => {
                const held = heldAt(string, place)
                const x =
                  place === 0
                    ? nut - openWidth / 2
                    : fretX(place) - fretWidth / 2
                return (
                  <g key={place}>
                    {onPick && place >= capo && (
                      <rect
                        className="pick"
                        x={place === 0 ? nut - openWidth : fretX(place - 1)}
                        y={stringY(string) - stringGap / 2}
                        width={place === 0 ? openWidth : fretWidth}
                        height={stringGap}
                        onClick={() => onPick({ string, fret: place - capo })}
                      >
                        <title>{`String ${string}, fret ${place - capo}`}</title>
                      </rect>
                    )}
                    {held && (
                      <g className="held">
                        <circle cx={x} cy={stringY(string)} r={dot} />
                        <text x={x} y={stringY(string) + dot * 0.45}>
                          {held.fret}
                        </text>
                      </g>
                    )}
                  </g>
                )
              })}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
