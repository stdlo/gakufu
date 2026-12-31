import {
  beatsOf,
  type CountedStep,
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
  ring: 'miss',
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

// What a stroke is drawn as. Where the hand passes and strikes nothing it is an
// arrow's shaft in dots, and one the page had an unknown number for is a ring
// round the place.
const DRAWN: Record<Extract<Stroke, string>, string> = {
  down: DOWN,
  downMuted: DOWN + MUTED,
  downAccented: DOWN + ACCENTED,
  up: UP,
  upMuted: UP + MUTED,
  upAccented: UP + ACCENTED,
  muted: 'M5 15l10 10M15 15L5 25',
  ring: 'M10 13v0M10 19.5v0M10 26v0',
  rest: 'M7 13v14M13 13v14',
}
const UNKNOWN = 'M10 15a5 5 0 1 0 0 10 5 5 0 0 0 0-10z'

// Steps with where each is in its pattern, in groups of so many.
type Placed = CountedStep & { place: number }

function inGroupsOf(size: number, steps: Placed[]): Placed[][] {
  return Array.from({ length: Math.ceil(steps.length / size) }, (_, index) =>
    steps.slice(index * size, (index + 1) * size),
  )
}

// A strum pattern as arrows, the way the hand goes, with the count under them.
// Each beat is a group with an edge, whose first count is strong, and what is
// played three in the time of two has the bracket and the 3 that print has.
export function StrumArrows(props: {
  pattern: StrumPattern
  time: TimeSignature
  // The step that sounds, while it is heard.
  soundsAt?: number | undefined
}) {
  const { pattern, time, soundsAt } = props
  const { triplets } = pattern
  const counted = beatsOf(pattern, time)
  // Every beat has as many steps, but for a last one that is cut short.
  const inBeat = counted[0]?.length ?? 0
  const beats = counted.map((beat, index) =>
    beat.map((step, at): Placed => ({ ...step, place: index * inBeat + at })),
  )
  const inWords = beats
    .flat()
    .map(({ stroke, count }) => `${count} ${strokeInWords(stroke)}`.trim())
    .join(', ')
  return (
    <span
      className="strum-arrows"
      role="img"
      aria-label={triplets ? `Triplets: ${inWords}` : inWords}
    >
      {beats.map((beat, index) => (
        <span key={index} className="beat">
          {inGroupsOf(triplets ? 3 : beat.length, beat).map((group, number) => (
            <span key={number} className="group">
              {triplets && <span className="three">3</span>}
              {group.map(({ stroke, count, place: at }) => (
                <span
                  key={at}
                  className="step"
                  data-stroke={stroke === 'ring' ? 'none' : undefined}
                  data-sounds={at === soundsAt || undefined}
                >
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
      ))}
    </span>
  )
}
