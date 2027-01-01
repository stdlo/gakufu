import type { DurationBase, NoteValue } from '@gakufu/core'

// A note is drawn, since few fonts have one: its head, its stem, and as many
// tails as its length has.
const HEAD = 'M2 15.6a2.9 2.1 -24 1 0 5.3-2.4a2.9 2.1 -24 1 0-5.3 2.4z'
const STEM = 'M7.3 13.6V1.5'
const TAILS: Partial<Record<DurationBase, number>> = {
  eighth: 1,
  '16th': 2,
  '32nd': 3,
  '64th': 4,
}

function drawnNote(base: DurationBase): string {
  const tails = Array.from(
    { length: TAILS[base] ?? 0 },
    (_, index) => `M7.3 ${1.5 + index * 2.6}c0 2.6 3.2 2.6 2.6 6`,
  )
  return [HEAD, ...(base === 'whole' ? [] : [STEM]), ...tails].join('')
}

// A tempo as print has it: the note that is one beat, and how many of them
// there are in a minute.
export function TempoMark(props: { beat: NoteValue; tempo: number }) {
  const { base, dots } = props.beat
  const isHollow = base === 'whole' || base === 'half'
  return (
    <span className="tempo-mark">
      <svg
        role="img"
        aria-label={`${dots > 0 ? 'dotted ' : ''}${base} note`}
        viewBox={`0 0 ${dots > 0 ? 13 : 10} 18`}
      >
        <path d={drawnNote(base)} />
        {!isHollow && <path className="filled" d={HEAD} />}
        {dots > 0 && <circle className="filled" cx="11" cy="14.4" r="1.1" />}
      </svg>
      {`= ${Number(props.tempo.toFixed(1))}`}
    </span>
  )
}
