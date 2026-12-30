import {
  countsOf,
  stepsInQuarter,
  type Stroke,
  type StrumPattern,
} from '@gakufu/song'
import type { TimeSignature } from '@gakufu/core'

// A stroke in words, as it is read aloud.
const STROKE_WORDS: Record<Extract<Stroke, string>, string> = {
  down: 'down',
  downMuted: 'down, muted',
  downAccented: 'down, accented',
  up: 'up',
  upMuted: 'up, muted',
  upAccented: 'up, accented',
  muted: 'muted',
  ring: 'let ring',
  rest: 'stop',
}

function strokeInWords(stroke: Stroke): string {
  return typeof stroke === 'string' ? STROKE_WORDS[stroke] : 'unknown'
}

const DOWN = 'M10 11v17M4 22l6 6 6-6'
const UP = 'M10 28V11M4 17l6-6 6 6'
// Over the arrow: a cross for damped strings, and a wedge for a louder stroke.
const MUTED = 'M7 1l6 6M13 1l-6 6'
const ACCENTED = 'M6 1l8 3-8 3'

// What a stroke is drawn as. One that rings on has nothing, and one the page
// had an unknown number for a ring round the place.
const DRAWN: Record<Extract<Stroke, string>, string> = {
  down: DOWN,
  downMuted: DOWN + MUTED,
  downAccented: DOWN + ACCENTED,
  up: UP,
  upMuted: UP + MUTED,
  upAccented: UP + ACCENTED,
  muted: 'M5 15l10 10M15 15L5 25',
  ring: '',
  rest: 'M7 13v14M13 13v14',
}
const UNKNOWN = 'M10 15a5 5 0 1 0 0 10 5 5 0 0 0 0-10z'

// The steps of a pattern a quarter note at a time, so that a line of them
// breaks only between two.
function byQuarter<Step>(steps: Step[], pattern: StrumPattern): Step[][] {
  // Triplets of quarters come three to two beats.
  const size = Number.isInteger(stepsInQuarter(pattern))
    ? stepsInQuarter(pattern)
    : 3
  return Array.from({ length: Math.ceil(steps.length / size) }, (_, index) =>
    steps.slice(index * size, (index + 1) * size),
  )
}

// A strum pattern as arrows, the way the hand goes, with the count under them.
export function StrumArrows(props: {
  pattern: StrumPattern
  time: TimeSignature
}) {
  const { pattern, time } = props
  const counts = countsOf(pattern, time)
  const steps = pattern.strokes.map((stroke, index) => ({
    stroke,
    count: counts[index] ?? '',
    index,
  }))
  const inWords = steps
    .map(({ stroke, count }) => `${count} ${strokeInWords(stroke)}`.trim())
    .join(', ')
  return (
    <span className="strum-arrows" role="img" aria-label={inWords}>
      {byQuarter(steps, pattern).map((beat) => (
        <span key={beat[0]?.index}>
          {beat.map(({ stroke, count, index }) => (
            <span key={index} className="step">
              <svg viewBox="0 0 20 30">
                <path
                  d={typeof stroke === 'string' ? DRAWN[stroke] : UNKNOWN}
                />
              </svg>
              <span>{count}</span>
            </span>
          ))}
        </span>
      ))}
    </span>
  )
}
