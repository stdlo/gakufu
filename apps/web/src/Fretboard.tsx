import type { TabPosition } from '@gakufu/core'

// The neck is drawn to the twelfth fret, or as far as the highest note.
const FRETS = 12
const INLAYS = [3, 5, 7, 9, 12]
const NUT = 30
const FRET_WIDTH = 24
const STRING_GAP = 19
const TOP = 14
const NOTE_NAMES = [
  'C',
  'C♯',
  'D',
  'E♭',
  'E',
  'F',
  'F♯',
  'G',
  'A♭',
  'A',
  'B♭',
  'B',
]

function fretX(fret: number): number {
  return NUT + fret * FRET_WIDTH
}

// A guitar's neck seen as tablature is written: the highest string on
// top, the nut on the left. It shows where the selected notes are
// fingered, and a click on a string at a fret asks for that note.
export function Fretboard(props: {
  // The open strings as MIDI notes, lowest first.
  tuning: number[]
  capo: number
  positions: TabPosition[]
  onPick: ((position: TabPosition) => void) | undefined
}) {
  const { tuning, capo, positions, onPick } = props
  const strings = tuning.length
  const height = TOP * 2 + (strings - 1) * STRING_GAP
  const stringY = (string: number) => TOP + (string - 1) * STRING_GAP
  // A fret is counted from the capo, and drawn where it is on the neck.
  const frets = Math.max(FRETS, ...positions.map((p) => p.fret + capo))
  const heldAt = (string: number, place: number) =>
    positions.find((p) => p.string === string && p.fret + capo === place)
  return (
    <svg
      className="fretboard"
      viewBox={`0 0 ${fretX(frets) + 8} ${height}`}
      role="img"
      aria-label={
        positions.length > 0
          ? 'Fretboard: ' +
            positions.map((p) => `string ${p.string} fret ${p.fret}`).join(', ')
          : 'Fretboard: nothing selected'
      }
    >
      {INLAYS.filter((fret) => fret <= frets).map((fret) => (
        <circle
          key={fret}
          className="inlay"
          cx={fretX(fret) - FRET_WIDTH / 2}
          cy={height / 2}
          r="3"
        />
      ))}
      {Array.from({ length: frets + 1 }, (_, fret) => (
        <line
          key={fret}
          className={fret === 0 ? 'nut' : 'fret'}
          x1={fretX(fret)}
          x2={fretX(fret)}
          y1={stringY(1)}
          y2={stringY(strings)}
        />
      ))}
      {capo > 0 && (
        <rect
          className="capo"
          x={fretX(capo) - FRET_WIDTH / 2 - 3}
          y={stringY(1) - 5}
          width="6"
          height={(strings - 1) * STRING_GAP + 10}
          rx="3"
        />
      )}
      {Array.from({ length: strings }, (_, index) => {
        const string = index + 1
        const open = tuning[strings - string] ?? 0
        return (
          <g key={string}>
            <line
              className="string"
              x1={NUT}
              x2={fretX(frets)}
              y1={stringY(string)}
              y2={stringY(string)}
            />
            <text className="open" x="4" y={stringY(string) + 4}>
              {NOTE_NAMES[open % 12]}
            </text>
            {Array.from({ length: frets + 1 }, (_, place) => {
              const held = heldAt(string, place)
              const x = place === 0 ? NUT - 7 : fretX(place) - FRET_WIDTH / 2
              return (
                <g key={place}>
                  {onPick && place >= capo && (
                    <rect
                      className="pick"
                      x={place === 0 ? NUT - 14 : fretX(place - 1)}
                      y={stringY(string) - STRING_GAP / 2}
                      width={place === 0 ? 14 : FRET_WIDTH}
                      height={STRING_GAP}
                      onClick={() => onPick({ string, fret: place - capo })}
                    >
                      <title>{`String ${string}, fret ${place - capo}`}</title>
                    </rect>
                  )}
                  {held && (
                    <g className="held">
                      <circle cx={x} cy={stringY(string)} r="7.5" />
                      <text x={x} y={stringY(string) + 3.5}>
                        {held.fret}
                      </text>
                    </g>
                  )}
                </g>
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}
