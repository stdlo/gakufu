import { tabPositions } from '@gakufu/core'
import type { Guitar } from '@gakufu/theory'
import type { ShownEvent } from './shown.ts'

const PER_ROW = 8
const COLUMN = 32
const STRING_GAP = 13
const EDGE = 12

// A passage as tablature: a line for each string, the highest on top,
// and on it the fret of each note, one event after another, with a
// barline where the next measure starts. It is how a run of notes is
// fingered on a guitar, where chord shapes show only notes held together.
// A note no string reaches is a cross in the middle of its column.
export function TabStrip(props: { events: ShownEvent[]; guitar: Guitar }) {
  const { tuning, capo } = props.guitar
  const columns = props.events.map((event, index) => ({
    places: tabPositions(event.notes, tuning, capo),
    startsMeasure:
      index > 0 && event.measure !== props.events[index - 1]?.measure,
  }))
  const rows = Array.from(
    { length: Math.ceil(columns.length / PER_ROW) },
    (_, row) => columns.slice(row * PER_ROW, (row + 1) * PER_ROW),
  )
  const bottom = EDGE + STRING_GAP * (tuning.length - 1)
  const spoken = columns
    .map(({ places }) =>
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
          viewBox={`0 0 ${EDGE * 2 + COLUMN * PER_ROW} ${bottom + EDGE}`}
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
          {row.map(
            ({ startsMeasure }, column) =>
              startsMeasure && (
                <line
                  key={`bar ${column}`}
                  x1={EDGE + COLUMN * column}
                  x2={EDGE + COLUMN * column}
                  y1={EDGE}
                  y2={bottom}
                />
              ),
          )}
          {row.flatMap(({ places }, column) =>
            places.map((place, note) => (
              <text
                key={`${column}:${note}`}
                className={place ? undefined : 'off'}
                x={EDGE + COLUMN * (column + 0.5)}
                y={place ? EDGE + STRING_GAP * (place.string - 1) : bottom / 2}
              >
                {place ? place.fret : '×'}
              </text>
            )),
          )}
        </svg>
      ))}
    </div>
  )
}
