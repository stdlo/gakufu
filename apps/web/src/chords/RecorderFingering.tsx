import type { Fingering, Hole } from '@gakufu/theory'

const CENTER = 33
const HOLE = 6
const SMALL_HOLE = 4
const PAIR_OFFSET = 5.5
const FIRST_HOLE = 14
const HOLE_GAP = 17
// The gap between the left hand's three holes and the right hand's four.
const HAND_GAP = 7
const HEIGHT = 156

function holeY(index: number): number {
  return FIRST_HOLE + HOLE_GAP * index + (index >= 3 ? HAND_GAP : 0)
}

// Beside each hole that changes.
const MARK_X = 49

function describe({ thumb, holes, bellClosed }: Fingering): string {
  const numbered = holes.map((hole, i) => `${i + 1} ${hole}`)
  const end = bellClosed ? ', end of the recorder closed' : ''
  return `Thumb ${thumb}, holes ${numbered.join(', ')}${end}`
}

type RoundProps = { x: number; y: number; radius: number; isClosed: boolean }

function RoundHole({ x, y, radius, isClosed }: RoundProps) {
  const state = isClosed ? 'closed' : 'open'
  return <circle className={state} cx={x} cy={y} r={radius} />
}

function ThumbHole({ hole }: { hole: Hole }) {
  const x = 9
  const y = FIRST_HOLE
  return (
    <>
      <RoundHole x={x} y={y} radius={HOLE} isClosed={hole === 'closed'} />
      {hole === 'half' && (
        <path
          className="closed"
          d={`M ${x} ${y - HOLE} A ${HOLE} ${HOLE} 0 0 0 ${x} ${y + HOLE} Z`}
        />
      )}
    </>
  )
}

// Holes 6 and 7 are two small holes side by side. With one of them closed
// it is the left one that is filled, as the published charts draw it.
function PairedHole({ hole, y }: { hole: Hole; y: number }) {
  return (
    <>
      <RoundHole
        x={CENTER - PAIR_OFFSET}
        y={y}
        radius={SMALL_HOLE}
        isClosed={hole !== 'open'}
      />
      <RoundHole
        x={CENTER + PAIR_OFFSET}
        y={y}
        radius={SMALL_HOLE}
        isClosed={hole === 'closed'}
      />
    </>
  )
}

// Points at a hole that changes: from the right, and at the thumb's from
// under it.
function ChangeMark({
  x,
  y,
  turn = 0,
}: {
  x: number
  y: number
  turn?: number
}) {
  return (
    <path
      className="change"
      d="M 0 0 L 6 -4 V 4 Z"
      transform={`translate(${x} ${y}) rotate(${turn})`}
    />
  )
}

// A recorder seen from the front, mouthpiece at the top, with the thumb
// hole from the back drawn beside it. A filled hole is covered. With the
// fingering before it, the holes that are not as they were there are marked.
export function RecorderFingering(props: {
  fingering: Fingering
  before?: Fingering
}) {
  const { fingering, before = fingering } = props
  return (
    <svg
      className="recorder-fingering"
      role="img"
      aria-label={describe(fingering)}
      width={56}
      height={HEIGHT}
      viewBox={`0 0 56 ${HEIGHT}`}
    >
      <path className="body" d={`M 20 1 V ${HEIGHT - 8} H 46 V 1`} />
      <ThumbHole hole={fingering.thumb} />
      {fingering.holes.map((hole, i) =>
        i < 5 ? (
          <RoundHole
            key={i}
            x={CENTER}
            y={holeY(i)}
            radius={HOLE}
            isClosed={hole === 'closed'}
          />
        ) : (
          <PairedHole key={i} hole={hole} y={holeY(i)} />
        ),
      )}
      {fingering.bellClosed && (
        <rect
          className="closed"
          x={18}
          y={HEIGHT - 8}
          width={30}
          height={5}
          rx={1}
        />
      )}
      {fingering.thumb !== before.thumb && (
        <ChangeMark x={9} y={FIRST_HOLE + HOLE + 3} turn={90} />
      )}
      {fingering.holes.map(
        (hole, i) =>
          hole !== before.holes[i] && (
            <ChangeMark key={i} x={MARK_X} y={holeY(i)} />
          ),
      )}
      {fingering.bellClosed !== before.bellClosed && (
        <ChangeMark x={MARK_X} y={HEIGHT - 5} />
      )}
    </svg>
  )
}
