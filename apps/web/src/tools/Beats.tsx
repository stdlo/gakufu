const IN_ONE_ROW = 6
// A block is never wider than this share of the row, so that a measure of one
// beat lights no more of the screen than one of four does.
const WIDEST_SHARE = 25

// The beats of a measure as blocks side by side, each with its number. The one
// that sounds is filled.
export function Beats(props: { beats: number; lit: number | undefined }) {
  const { beats, lit } = props
  // More than fit in one row stand in two.
  const columns = beats > IN_ONE_ROW ? Math.ceil(beats / 2) : beats
  return (
    <ol
      className="beat-blocks"
      aria-hidden="true"
      style={{
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        width: `${Math.min(100, columns * WIDEST_SHARE)}%`,
      }}
    >
      {Array.from({ length: beats }, (_, beat) => (
        <li key={beat} data-lit={beat === lit || undefined}>
          <span>{beat + 1}</span>
        </li>
      ))}
    </ol>
  )
}
