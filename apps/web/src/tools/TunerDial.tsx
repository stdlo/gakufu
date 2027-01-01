import { IN_TUNE_CENTS } from './reading.ts'

// The line shows this many cents to each side, and a needle further off
// stands at its end.
const WIDEST = 50
// Half the line, half the needle, and how far from the middle the needle
// stands while it is wholly in the box, in the drawing's own units.
const END = 100
const NEEDLE = 4
const IN_BOX = 8
const BOX = IN_BOX + NEEDLE

// Where the needle stands on the line. The box is as wide as what counts as
// in tune, so that the needle is in it just when the tuner says so: the cents
// within that are spread over the box, and those beyond over the rest.
function placeOf(cents: number, isInTune: boolean): number {
  const off = Math.min(WIDEST, Math.abs(cents))
  const beyond = Math.max(0, off - IN_TUNE_CENTS) / (WIDEST - IN_TUNE_CENTS)
  const place = isInTune
    ? Math.min(1, off / IN_TUNE_CENTS) * IN_BOX
    : BOX + NEEDLE + beyond * (END - BOX - NEEDLE)
  return Math.sign(cents) * place
}

// How far off the note is: one needle on a line, and one box at its middle
// to bring it into. The words over it say the same, so it is no more than a
// drawing.
export function TunerDial(props: {
  cents: number | undefined
  isInTune: boolean
}) {
  const { cents, isInTune } = props
  return (
    <svg
      className="tuner-dial"
      viewBox={`${-END - NEEDLE} 0 ${2 * (END + NEEDLE)} 40`}
      aria-hidden="true"
    >
      <path d={`M${-END} 20H${-BOX}M${BOX} 20H${END}`} />
      <rect x={-BOX} y="5" width={2 * BOX} height="30" />
      {cents !== undefined && (
        <rect
          className="tuner-needle"
          x={placeOf(cents, isInTune) - NEEDLE}
          y="1"
          width={2 * NEEDLE}
          height="38"
        />
      )}
    </svg>
  )
}
