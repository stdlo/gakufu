import { midiNumber, type Pitch } from '@gakufu/core'
import { keyboardStart, pitchClassName } from '@gakufu/theory'

const KEYS = 24
export const WHITE_WIDTH = 18
const WHITE_HEIGHT = 74
export const BLACK_WIDTH = 12
const BLACK_HEIGHT = 46

// The names of the white keys by semitones above C. The rest are black.
const WHITE_NAMES = new Map([
  [0, 'C'],
  [2, 'D'],
  [4, 'E'],
  [5, 'F'],
  [7, 'G'],
  [9, 'A'],
  [11, 'B'],
])

type Key = { midi: number; x: number; whiteName: string | undefined }

// So many keys from left to right, from a white one. A black key sits over
// the line between the white keys around it.
export function keysFrom(start: number, count: number): Key[] {
  let x = 0
  return Array.from({ length: count }, (_, i) => {
    const midi = start + i
    const whiteName = WHITE_NAMES.get(midi % 12)
    const key = { midi, whiteName, x: whiteName ? x : x - BLACK_WIDTH / 2 }
    if (whiteName) x += WHITE_WIDTH
    return key
  })
}

export function keysText(pitches: Pitch[]): string {
  const names = pitches.map((pitch) => pitchClassName(pitch) + pitch.octave)
  return `Keys ${names.join(' ')}`
}

type Props = {
  // The keys to press, no more than two octaves apart.
  pitches: Pitch[]
  // Whether every key has its name on it, for which a small one has no room.
  showNames?: boolean
}

// A two-octave keyboard with the keys to press filled in.
export function PianoKeys({ pitches, showNames = true }: Props) {
  const pressed = new Map(
    pitches.map((pitch) => [midiNumber(pitch), pitchClassName(pitch)]),
  )
  const keys = keysFrom(keyboardStart(pitches), KEYS)
  const white = keys.filter(({ whiteName }) => whiteName)
  const black = keys.filter(({ whiteName }) => !whiteName)
  const drawKey = ({ midi, x, whiteName }: Key) => {
    const width = whiteName ? WHITE_WIDTH : BLACK_WIDTH
    const height = whiteName ? WHITE_HEIGHT : BLACK_HEIGHT
    const color = whiteName ? 'white' : 'black'
    const state = pressed.has(midi) ? 'pressed' : 'idle'
    return (
      <g key={midi} className={`${color} ${state}`}>
        <rect x={x} y={0} width={width} height={height} rx={2} />
        {showNames && (
          <text x={x + width / 2} y={height - 9}>
            {pressed.get(midi) ?? whiteName}
          </text>
        )}
      </g>
    )
  }
  return (
    <svg
      className="piano-keys"
      role="img"
      aria-label={keysText(pitches)}
      viewBox={`-1 -1 ${WHITE_WIDTH * white.length + 2} ${WHITE_HEIGHT + 2}`}
    >
      {white.map(drawKey)}
      {black.map(drawKey)}
    </svg>
  )
}
