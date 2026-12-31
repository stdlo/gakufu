import { midiNumber, type Pitch } from '@gakufu/core'
import { pitchClassName, type HandKey } from '@gakufu/theory'
import { use, useRef, useState } from 'react'
import { markClass, type HandMark } from '../handMarks.ts'
import { useRoom, type Room } from '../width.ts'
import { WindowFits } from '../windowFits.ts'
import { BLACK_WIDTH, keysFrom, WHITE_WIDTH } from './PianoKeys.tsx'

const WHITE_HEIGHT = 70
const BLACK_HEIGHT = 40
// The next shape's marks stand over the present one's, so that a key in both
// shows the finger it has in each.
const PRESENT_ROW = 10
const NEXT_ROW = 25
// Under the keys, for their names, and round all of it.
const NAMES = 14
const OCTAVE_WIDTH = 7 * WHITE_WIDTH
// How much wider or longer than usual the keys go, in a room that is wider or
// higher than they are.
const STRETCH = 1.5
// Where a black key has its name, over the marks.
const BLACK_NAME = 7
// How round the corners of a key are.
const ROUND = 2

const MIDDLE_C = 60

// About how wide an octave is drawn, in pixels, and the fewest and the most that
// are, where a hand needs no more: a wider room has more keys and not larger.
const OCTAVE = 190
const FEWEST = 2
const MOST = 4

function octavesIn({ width, height }: Room, isFilled: boolean): number {
  const octave = isFilled
    ? (OCTAVE_WIDTH * height) / (WHITE_HEIGHT + NAMES)
    : OCTAVE
  const fitting = Math.round(width / octave) || FEWEST
  return Math.min(MOST, Math.max(FEWEST, fitting))
}

// How the keys fill a room: how large, how wide each white one is, and how
// long.
function sizeWithin({ width, height }: Room, octaves: number) {
  const usual = OCTAVE_WIDTH * octaves + 2
  const scale = Math.min(width / usual, height / (WHITE_HEIGHT + NAMES))
  return {
    scale,
    across: Math.min(STRETCH, width / scale / usual),
    long: Math.min(STRETCH * WHITE_HEIGHT, height / scale - NAMES),
  }
}

// The octaves that are drawn: from which C, and how many for the room and for
// the hand.
type Range = { start: number; octaves: number; fitting: number }

// The range there was, while it has all the keys, so that they stay in their
// places as the notes go by, and else one with those in its middle.
function rangeFor(
  midis: number[],
  fitting: number,
  before: Range | undefined,
): Range {
  const lowest = midis.length > 0 ? Math.min(...midis) : MIDDLE_C
  const highest = Math.max(lowest, ...midis)
  if (
    before?.fitting === fitting &&
    (midis.length === 0 ||
      (lowest >= before.start && highest < before.start + 12 * before.octaves))
  ) {
    return before
  }
  const lowestC = lowest - (lowest % 12)
  const needed = Math.floor((highest - lowestC) / 12) + 1
  const octaves = Math.max(fitting, needed)
  const start = lowestC - 12 * Math.floor((octaves - needed) / 2)
  return { start, octaves, fitting }
}

// The keys of one colour as one shape: there are up to seventy, which are drawn
// anew at each step as a window is resized.
function outlineOf(lefts: number[], width: number, height: number): string {
  const across = width - 2 * ROUND
  const down = height - 2 * ROUND
  const turn = (x: number, y: number) =>
    `a${ROUND} ${ROUND} 0 0 1 ${x * ROUND} ${y * ROUND}`
  const key = [
    `h${across}${turn(1, 1)}v${down}${turn(-1, 1)}`,
    `h${-across}${turn(-1, -1)}v${-down}${turn(1, -1)}z`,
  ].join('')
  return lefts.map((x) => `M${x + ROUND} 0${key}`).join('')
}

function keyNames(keys: HandKey[]): string {
  return keys
    .map(({ pitch, finger }) => {
      const name = pitchClassName(pitch) + pitch.octave
      return finger ? `${name} finger ${finger}` : name
    })
    .join(', ')
}

type Props = {
  // The notes at the cursor.
  now: Pitch[]
  hand: HandKey[]
  next: HandKey[]
  // Whether every white key has its name, and each black one with a mark.
  hasNames: boolean
}

// The keys under a hand, each with its finger, and in a broken outline those
// it goes to next: whole octaves, from a C, with the hand in their middle.
export function HandKeys(props: Props) {
  const { now, hand, next, hasNames } = props
  const box = useRef<HTMLDivElement>(null)
  const room = useRoom(box)
  const { isFilled, isResizing } = use(WindowFits)
  const midiOf = ({ pitch }: HandKey) => midiNumber(pitch)
  const midis = [...hand, ...next].map(midiOf)
  const [before, setRange] = useState<Range>()
  const fitting =
    isResizing && before ? before.fitting : octavesIn(room, isFilled)
  const range = rangeFor(midis, fitting, before)
  if (range !== before) setRange(range)
  const { start, octaves } = range
  const within =
    isFilled && room.height > 0 ? sizeWithin(room, octaves) : undefined
  const { across, long, scale } = within ?? { across: 1, long: WHITE_HEIGHT }
  const whiteWidth = WHITE_WIDTH * across
  const blackWidth = BLACK_WIDTH * across
  const blackLong = (BLACK_HEIGHT / WHITE_HEIGHT) * long
  const width = OCTAVE_WIDTH * octaves * across + 2
  const height = long + NAMES
  const keys = keysFrom(start, octaves * 12).map((key) => ({
    ...key,
    x: key.x * across,
  }))
  const white = keys.filter(({ whiteName }) => whiteName !== undefined)
  const black = keys.filter(({ whiteName }) => whiteName === undefined)
  const leftsOf = (some: typeof keys) => some.map(({ x }) => x)
  const pressed = new Set(now.map(midiNumber))
  const stays = (key: HandKey, others: HandKey[]) =>
    others.some(
      (other) => midiOf(other) === midiOf(key) && other.finger === key.finger,
    )

  const drawMark = (mark: HandMark, key: HandKey, isStaying = false) => {
    const place = keys.find(({ midi }) => midi === midiOf(key))
    if (!place) return null
    const isWhite = place.whiteName !== undefined
    const x = place.x + (isWhite ? whiteWidth : blackWidth) / 2
    const foot = isWhite ? long : blackLong
    const y = foot - (mark === 'next' ? NEXT_ROW : PRESENT_ROW)
    return (
      <g
        key={`${mark} ${place.midi}`}
        className={markClass(mark, isStaying)}
        transform={`translate(${x} ${y})`}
      >
        {isStaying && <circle className="ring" r="7.5" />}
        <circle r="5.5" />
        <text>{key.finger}</text>
        {hasNames && !isWhite && (
          <text className="key-name" y={BLACK_NAME - y}>
            {pitchClassName(key.pitch)}
          </text>
        )}
      </g>
    )
  }

  return (
    <div className="keys-room" ref={box}>
      <svg
        className="hand-keys"
        role="img"
        aria-label={[
          keyNames(hand) || 'No key',
          next.length > 0 && keyNames(next),
        ]
          .filter(Boolean)
          .join('; next ')}
        viewBox={`-1 -1 ${width} ${height}`}
        width={scale && width * scale}
        height={scale && height * scale}
      >
        <path
          className="white"
          d={outlineOf(leftsOf(white), whiteWidth, long)}
        />
        <path
          className="black"
          d={outlineOf(leftsOf(black), blackWidth, blackLong)}
        />
        {white
          .filter(({ whiteName }) => hasNames || whiteName === 'C')
          .map(({ midi, x, whiteName }) => (
            <text key={midi} x={x + whiteWidth / 2} y={long + 7}>
              {whiteName === 'C' ? `C${midi / 12 - 1}` : whiteName}
            </text>
          ))}
        {next.map((key) => drawMark('next', key))}
        {hand.map((key) =>
          drawMark(
            pressed.has(midiOf(key)) ? 'now' : 'hand',
            key,
            stays(key, next),
          ),
        )}
      </svg>
    </div>
  )
}
