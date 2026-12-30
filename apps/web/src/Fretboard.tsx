import type { TabPosition } from '@gakufu/core'
import type { HandPlace } from '@gakufu/theory'
import { useEffect, useRef } from 'react'
import { markClass, type HandMark } from './handMarks.ts'
import { usePointer } from './pointer.ts'

// The neck is drawn to the twelfth fret, or as far as the highest note.
const FRETS = 12
const INLAYS = [3, 5, 7, 9, 12]
// The frets with a number under them, counted from the capo as tablature is.
const NUMBERED = [1, 3, 5, 7, 9, 12]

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
  // How high the row of fret numbers under the strings is.
  numbers: number
}

// Drawn as wide as the panel, to see it all at once.
const WHOLE: Size = {
  nut: 30,
  openWidth: 14,
  fretWidth: 24,
  stringGap: 19,
  top: 14,
  dot: 7.5,
  numbers: 10,
}
// Drawn as wide as the screen is: a longer neck, which is no higher for it.
const LONG: Size = { ...WHOLE, nut: 34, openWidth: 18, fretWidth: 62 }
// Drawn at this size in pixels, whatever the panel's width: every place on a
// string is as large as a fingertip, and the rest of the neck is slid to.
const FOR_FINGERS: Size = {
  nut: 64,
  openWidth: 44,
  fretWidth: 44,
  stringGap: 44,
  top: 22,
  dot: 13,
  numbers: 16,
}

// The same with room for a longer neck, which more of is in sight then.
const LONG_FOR_FINGERS: Size = { ...FOR_FINGERS, fretWidth: 60 }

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

function isIn(places: TabPosition[], { string, fret }: TabPosition): boolean {
  return places.some((one) => one.string === string && one.fret === fret)
}

// A guitar's neck seen as tablature is written: the highest string on
// top, the nut on the left. It shows where the selected notes are fingered,
// the rest of the shape the hand holds with them, and the shape it goes to
// next. A mark has the number of its finger, and the frets are numbered under
// the strings. A click on a string at a fret asks for that note. On a touch
// screen it is larger while notes can be asked for.
export function Fretboard(props: {
  // The open strings as MIDI notes, lowest first.
  tuning: number[]
  capo: number
  positions: TabPosition[]
  // Every place the hand holds, those of the selected notes too.
  hand: HandPlace[] | undefined
  next: HandPlace[] | undefined
  // Whether it stands where it can be as wide as the screen.
  isLong: boolean
  // What a mark says in place of its finger: with none, the finger.
  nameOf: ((position: TabPosition) => string) | undefined
  onPick: ((position: TabPosition) => void) | undefined
}) {
  const { tuning, capo, positions, hand = [], next = [], onPick } = props
  const { isLong, nameOf } = props
  const isForFingers = usePointer() === 'touch' && onPick !== undefined
  const whole = isLong ? LONG : WHOLE
  const forFingers = isLong ? LONG_FOR_FINGERS : FOR_FINGERS
  const { nut, openWidth, fretWidth, stringGap, top, dot, numbers } =
    isForFingers ? forFingers : whole
  const fretX = (fret: number) => nut + fret * fretWidth
  const strings = tuning.length
  const height = top * 2 + (strings - 1) * stringGap + numbers
  const stringY = (string: number) => top + (string - 1) * stringGap
  // A fret is counted from the capo, and drawn where it is on the neck.
  const frets = Math.max(
    FRETS,
    ...[...positions, ...hand, ...next].map((p) => p.fret + capo),
  )
  const width = fretX(frets) + 8

  const fingerAt = ({ string, fret }: TabPosition) =>
    hand.find((one) => one.string === string && one.fret === fret)?.finger
  const drawMark = (mark: HandMark) => (place: HandPlace) => {
    const { string, fret, finger } = place
    const x =
      fret + capo === 0
        ? nut - openWidth / 2
        : fretX(fret + capo) - fretWidth / 2
    const y = stringY(string)
    const stays = mark !== 'next' && isIn(next, place)
    return (
      <g key={`${mark} ${string} ${fret}`} className={markClass(mark, stays)}>
        {stays && <circle className="ring" cx={x} cy={y} r={dot + 2} />}
        <circle cx={x} cy={y} r={mark === 'now' ? dot : dot - 1.5} />
        <text x={x} y={y + dot * 0.45}>
          {nameOf ? nameOf(place) : fret === 0 ? 0 : finger}
        </text>
      </g>
    )
  }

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
                if (!onPick || place < capo) return null
                return (
                  <rect
                    key={place}
                    className="pick"
                    x={place === 0 ? nut - openWidth : fretX(place - 1)}
                    y={stringY(string) - stringGap / 2}
                    width={place === 0 ? openWidth : fretWidth}
                    height={stringGap}
                    onClick={() => onPick({ string, fret: place - capo })}
                  >
                    <title>{`String ${string}, fret ${place - capo}`}</title>
                  </rect>
                )
              })}
            </g>
          )
        })}
        {NUMBERED.filter((fret) => fret + capo <= frets).map((fret) => (
          <text
            key={fret}
            className="fret-number"
            x={fretX(fret + capo) - fretWidth / 2}
            y={height - 1}
          >
            {fret}
          </text>
        ))}
        {next.filter((place) => !isIn(hand, place)).map(drawMark('next'))}
        {hand.filter((place) => !isIn(positions, place)).map(drawMark('hand'))}
        {positions
          .filter((place, index) => !isIn(positions.slice(0, index), place))
          .map((place) => ({ ...place, finger: fingerAt(place) }))
          .map(drawMark('now'))}
      </svg>
    </div>
  )
}
