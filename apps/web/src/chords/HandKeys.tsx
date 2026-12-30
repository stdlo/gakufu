import { midiNumber, type Pitch } from '@gakufu/core'
import { pitchClassName, type HandKey } from '@gakufu/theory'
import { markClass, type HandMark } from '../handMarks.ts'
import { BLACK_WIDTH, keysFrom, WHITE_WIDTH } from './PianoKeys.tsx'

const WHITE_HEIGHT = 70
const BLACK_HEIGHT = 40
// The next shape's marks stand over the present one's, so that a key in both
// shows the finger it has in each.
const PRESENT_ROW = 10
const NEXT_ROW = 25
const FEWEST_OCTAVES = 2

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
}

// The keys under a hand, each with its finger, and in a broken outline those
// it goes to next: as many whole octaves, from a C, as both need.
export function HandKeys({ now, hand, next }: Props) {
  const midiOf = ({ pitch }: HandKey) => midiNumber(pitch)
  const midis = [...hand, ...next].map(midiOf)
  const lowest = Math.min(...midis)
  const start = lowest - (lowest % 12)
  const octaves = Math.max(
    FEWEST_OCTAVES,
    Math.floor((Math.max(...midis) - start) / 12) + 1,
  )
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
      </g>
    )
  }

  return (
    <svg
      className="hand-keys"
      role="img"
      aria-label={
        next.length > 0
          ? `${keyNames(hand)}; next ${keyNames(next)}`
          : keyNames(hand)
      }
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
              {whiteName === 'C' && (
                <text x={x + WHITE_WIDTH / 2} y={WHITE_HEIGHT + 7}>
                  C{midi / 12 - 1}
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
  )
}
