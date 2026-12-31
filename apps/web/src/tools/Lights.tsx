const IN_ONE_ROW = 6

// The lights of a measure's beats, one of which is on.
export function Lights(props: { beats: number; lit: number | undefined }) {
  const { beats, lit } = props
  // More than fit in one row stand in two.
  const columns = beats > IN_ONE_ROW ? Math.ceil(beats / 2) : beats
  return (
    <ol
      className="lights"
      aria-hidden="true"
      style={{
        gridTemplateColumns: `repeat(${columns}, minmax(0, 4rem))`,
      }}
    >
      {Array.from({ length: beats }, (_, beat) => (
        <li key={beat} data-lit={beat === lit || undefined} />
      ))}
    </ol>
  )
}
