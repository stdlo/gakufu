import { barres, frettedFrets, type Shape } from '@gakufu/theory'

const STRING_GAP = 15
const FRET_GAP = 19
const LEFT = 26
const TOP = 18
const RIGHT = 10
const BOTTOM = 6
const DOT = 6.5
const FEWEST_ROWS = 4

export function fretsText({ frets }: Shape): string {
  return frets.map((fret) => fret ?? 'x').join(' ')
}

// The first fret drawn: the nut end, unless the shape reaches past the
// four frets that show there.
function firstRow(pressed: number[]): number {
  return Math.max(0, ...pressed) > FEWEST_ROWS ? Math.min(...pressed) : 1
}

// A chord box, lowest string on the left. Dots carry finger numbers, a bar
// joins the strings one finger holds, o is an open string, and x is one
// not played.
export function GuitarDiagram({ shape }: { shape: Shape }) {
  const { frets, fingers } = shape
  const pressed = frettedFrets(shape)
  const first = firstRow(pressed)
  const rows = Math.max(FEWEST_ROWS, Math.max(0, ...pressed) - first + 1)
  const right = LEFT + STRING_GAP * (frets.length - 1)
  const bottom = TOP + FRET_GAP * rows
  const stringX = (string: number) => LEFT + STRING_GAP * string
  const fretY = (fret: number) => TOP + FRET_GAP * (fret - first + 0.5)
  return (
    <svg
      className="guitar-diagram"
      role="img"
      aria-label={`Frets ${fretsText(shape)}`}
      width={right + RIGHT}
      height={bottom + BOTTOM}
      viewBox={`0 0 ${right + RIGHT} ${bottom + BOTTOM}`}
    >
      {Array.from({ length: rows + 1 }, (_, row) => (
        <line
          key={row}
          className={row === 0 && first === 1 ? 'nut' : 'fret'}
          x1={LEFT}
          x2={right}
          y1={TOP + FRET_GAP * row}
          y2={TOP + FRET_GAP * row}
        />
      ))}
      {first > 1 && (
        <text className="position" x={LEFT - 16} y={fretY(first)}>
          {first}
        </text>
      )}
      {frets.map((fret, string) => (
        <g key={string}>
          <line
            className="string"
            x1={stringX(string)}
            x2={stringX(string)}
            y1={TOP}
            y2={bottom}
          />
          {!fret && (
            <text className="above" x={stringX(string)} y={TOP - 9}>
              {fret === 0 ? 'o' : 'x'}
            </text>
          )}
        </g>
      ))}
      {barres(shape).map(({ finger, fret, from, to }) => (
        <line
          key={finger}
          className="barre"
          x1={stringX(from)}
          x2={stringX(to)}
          y1={fretY(fret)}
          y2={fretY(fret)}
        />
      ))}
      {frets.map(
        (fret, string) =>
          fret !== undefined &&
          fret > 0 && (
            <g key={string}>
              <circle
                className="dot"
                cx={stringX(string)}
                cy={fretY(fret)}
                r={DOT}
              />
              <text className="finger" x={stringX(string)} y={fretY(fret)}>
                {fingers[string]}
              </text>
            </g>
          ),
      )}
    </svg>
  )
}
