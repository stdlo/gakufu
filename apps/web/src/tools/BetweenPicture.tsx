import type { Between } from '@gakufu/tools'

const HEAD_GAP = 11
const TOP = 9
const FOOT = 27

// A beat's notes as they are written: one, two, three, or four of them under
// their beams.
export function BetweenPicture({ parts }: { parts: Between }) {
  const heads = Array.from({ length: parts }, (_, index) => index * HEAD_GAP)
  const last = (parts - 1) * HEAD_GAP
  return (
    <svg
      className="between-picture"
      viewBox={`-7 0 ${last + 14} 34`}
      aria-hidden="true"
    >
      {heads.map((x) => (
        <g key={x}>
          <ellipse
            cx={x}
            cy={FOOT}
            rx="4.6"
            ry="3.4"
            transform={`rotate(-20 ${x} ${FOOT})`}
          />
          <path d={`M${x + 4} ${FOOT - 1}V${TOP}`} />
        </g>
      ))}
      {parts > 1 && <path strokeWidth="3" d={`M3.4 ${TOP}H${last + 4.6}`} />}
      {parts === 4 && (
        <path strokeWidth="3" d={`M3.4 ${TOP + 5}H${last + 4.6}`} />
      )}
      {parts === 3 && (
        <text x={last / 2 + 4} y="6">
          3
        </text>
      )}
    </svg>
  )
}
