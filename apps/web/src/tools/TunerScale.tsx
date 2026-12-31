// The scale shows this many cents to each side, and a mark further off stands
// at its end.
const WIDEST = 50
const STEP = 10
// How wide it is drawn, in its own units, of two to a cent.
const WIDTH = 2 * WIDEST

const MARKS = Array.from(
  { length: (2 * WIDEST) / STEP + 1 },
  (_, index) => index * STEP - WIDEST,
)

// How far off the note is, as a mark on a scale with the note at its middle.
// The words beside it say the same, so it is no more than a drawing.
export function TunerScale(props: {
  cents: number | undefined
  isInTune: boolean
}) {
  const { cents, isInTune } = props
  const at = Math.max(-WIDEST, Math.min(WIDEST, cents ?? 0)) * 2
  return (
    <svg
      className="tuner-scale"
      viewBox={`${-WIDTH - 8} 0 ${2 * WIDTH + 16} 44`}
      aria-hidden="true"
      data-in-tune={isInTune || undefined}
    >
      {MARKS.map((mark) => (
        <path
          key={mark}
          d={`M${2 * mark} ${mark === 0 ? 0 : 22}V34`}
          strokeWidth={mark === 0 ? 3 : 1}
        />
      ))}
      {cents !== undefined && (
        <path className="tuner-mark" d={`M${at} 24l-8 18h16z`} />
      )}
    </svg>
  )
}
