// The music font's treble clef, and a quarter note with its stem up and
// with it down.
const CLEF = '\uE050'
const STEM_UP = '\uE1D5'
const STEM_DOWN = '\uE1D6'

// The five lines of a staff, from the top, four units apart.
const LINES = [10, 14, 18, 22, 26]
// Each note of the measure: how far along it stands, and on which line
// or space.
const NOTES = [
  { x: 21, y: 22, glyph: STEM_UP },
  { x: 32, y: 18, glyph: STEM_UP },
  { x: 43, y: 14, glyph: STEM_DOWN },
]

// One measure of music, drawn small in the colour of the text around it:
// what a choice of paper or of the music's size is shown with. The music
// font's signs are four staff spaces to the em.
export function Measure(props: { scale?: number }) {
  const { scale = 1 } = props
  return (
    <svg
      className="measure"
      viewBox="0 0 56 36"
      width={42 * scale}
      height={27 * scale}
      aria-hidden="true"
    >
      <path
        d={`${LINES.map((y) => `M0 ${y}h55.5`).join('')}M55.5 10v16`}
        fill="none"
        stroke="currentColor"
        strokeWidth="0.6"
      />
      <text fontFamily="Bravura" fontSize="16" fill="currentColor">
        <tspan x="2" y="22">
          {CLEF}
        </tspan>
        {NOTES.map(({ x, y, glyph }) => (
          <tspan key={x} x={x} y={y}>
            {glyph}
          </tspan>
        ))}
      </text>
    </svg>
  )
}
