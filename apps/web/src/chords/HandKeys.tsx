import { midiNumber, type Pitch } from '@gakufu/core'
import { pitchClassName, type HandKey } from '@gakufu/theory'
import { useRef } from 'react'
import { markClass, type HandMark } from '../handMarks.ts'
import { useWidth } from '../width.ts'
import { BLACK_WIDTH, keysFrom, WHITE_WIDTH } from './PianoKeys.tsx'

const WHITE_HEIGHT = 70
const BLACK_HEIGHT = 40
// The next shape's marks stand over the present one's, so that a key in both
// shows the finger it has in each.
const PRESENT_ROW = 10
const NEXT_ROW = 25
// Where a black key has its name, over the marks.
const BLACK_NAME = 7

const MIDDLE_C = 60

// About how wide an octave is drawn, in pixels, and the fewest and the most that
// are, where a hand needs no more: a wider room has more keys and not larger.
const OCTAVE = 190
const FEWEST = 2
const MOST = 6

function octavesIn(room: number): number {
  return Math.min(MOST, Math.max(FEWEST, Math.round(room / OCTAVE)))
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
  const room = useWidth(box)
  const midiOf = ({ pitch }: HandKey) => midiNumber(pitch)
  const midis = [...hand, ...next].map(midiOf)
  const lowest = midis.length > 0 ? Math.min(...midis) : MIDDLE_C
  const highest = Math.max(lowest, ...midis)
  const lowestC = lowest - (lowest % 12)
  const needed = Math.floor((highest - lowestC) / 12) + 1
  const octaves = Math.max(octavesIn(room), needed)
  const start = lowestC - 12 * Math.floor((octaves - needed) / 2)
  const keys = keysFrom(start, octaves * 12)
  const pressed = new Set(now.map(midiNumber))
  const stays = (key: HandKey, others: HandKey[]) =>
    others.some(
      (other) => midiOf(other) === midiOf(key) && other.finger === key.finger,
    )

  const drawMark = (mark: HandMark, key: HandKey, isStaying = false) => {
    const place = keys.find(({ midi }) => midi === midiOf(key))
    if (!place) return null
    const isWhite = place.whiteName !== undefined
    const x = place.x + (isWhite ? WHITE_WIDTH : BLACK_WIDTH) / 2
    const foot = isWhite ? WHITE_HEIGHT : BLACK_HEIGHT
    const y = foot - (mark === 'next' ? NEXT_ROW : PRESENT_ROW)
    return (
      <g key={`${mark} ${place.midi}`} className={markClass(mark, isStaying)}>
        {isStaying && <circle className="ring" cx={x} cy={y} r="7.5" />}
        <circle cx={x} cy={y} r="5.5" />
        <text x={x} y={y}>
          {key.finger}
        </text>
        {hasNames && !isWhite && (
          <text className="key-name" x={x} y={BLACK_NAME}>
            {pitchClassName(key.pitch)}
          </text>
        )}
      </g>
    )
  }

  return (
    <div ref={box}>
      <svg
        className="hand-keys"
        role="img"
        aria-label={[
          keyNames(hand) || 'No key',
          next.length > 0 && keyNames(next),
        ]
          .filter(Boolean)
          .join('; next ')}
        viewBox={`-1 -1 ${WHITE_WIDTH * 7 * octaves + 2} ${WHITE_HEIGHT + 14}`}
      >
        {[true, false].map((isWhite) =>
          keys
            .filter(({ whiteName }) => (whiteName !== undefined) === isWhite)
            .map(({ midi, x, whiteName }) => (
              <g key={midi} className={isWhite ? 'white' : 'black'}>
                <rect
                  x={x}
                  y={0}
                  width={isWhite ? WHITE_WIDTH : BLACK_WIDTH}
                  height={isWhite ? WHITE_HEIGHT : BLACK_HEIGHT}
                  rx={2}
                />
                {whiteName && (hasNames || whiteName === 'C') && (
                  <text x={x + WHITE_WIDTH / 2} y={WHITE_HEIGHT + 7}>
                    {whiteName === 'C' ? `C${midi / 12 - 1}` : whiteName}
                  </text>
                )}
              </g>
            )),
        )}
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
