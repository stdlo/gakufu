import { tabPositions, type Note } from '@gakufu/core'
import type { Guitar } from '@gakufu/theory'

const PER_ROW = 8
const COLUMN = 32
const STRING_GAP = 13
const EDGE = 12

// A passage as tablature: a line for each string, the highest on top,
// and on it the fret of each note, one event after another. It is how a
// run of notes is fingered on a guitar, where chord shapes show only
// notes held together.
export function TabStrip(props: { run: Note[][]; guitar: Guitar }) {
  const { tuning, capo } = props.guitar
  const events = props.run.map((notes) => tabPositions(notes, tuning, capo))
  const rows = Array.from(
    { length: Math.ceil(events.length / PER_ROW) },
    (_, row) => events.slice(row * PER_ROW, (row + 1) * PER_ROW),
  )
  const height = EDGE * 2 + STRING_GAP * (tuning.length - 1)
  const spoken = events
    .map((places) =>
      places
        .map((place) =>
          place ? `string ${place.string} fret ${place.fret}` : 'off the neck',
        )
        .join(' and '),
    )
    .join(', ')
  return (
    <div className="tab-strip" role="img" aria-label={`Tablature: ${spoken}`}>
      {rows.map((row, index) => (
        <svg
          key={index}
          viewBox={`0 0 ${EDGE * 2 + COLUMN * PER_ROW} ${height}`}
          aria-hidden="true"
        >
          {tuning.map((_, string) => (
            <line
              key={string}
              x1={EDGE}
              x2={EDGE + COLUMN * PER_ROW}
              y1={EDGE + STRING_GAP * string}
              y2={EDGE + STRING_GAP * string}
            />
          ))}
          {row.flatMap((places, column) =>
            places.map(
              (place) =>
                place && (
                  <text
                    key={`${column}:${place.string}`}
                    x={EDGE + COLUMN * (column + 0.5)}
                    y={EDGE + STRING_GAP * (place.string - 1)}
                  >
                    {place.fret}
                  </text>
                ),
            ),
          )}
        </svg>
      ))}
    </div>
  )
}
