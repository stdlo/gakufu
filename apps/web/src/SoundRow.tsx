// A sound that a part can be played in: a button that chooses it, with its
// name at one end and what is known of it at the other, and one that plays a
// few notes in it first.
export function SoundRow(props: {
  name: string
  detail?: string
  // What choosing it is, as a tooltip.
  title?: string
  isChosen: boolean
  onChoose: () => void
  onHear: () => void
}) {
  const { name, detail } = props
  return (
    <div className="sound">
      <button
        type="button"
        aria-label={detail ? `${name}, ${detail}` : undefined}
        aria-pressed={props.isChosen}
        title={props.title}
        onClick={props.onChoose}
      >
        <span>{name}</span>
        {detail && <span className="detail">{detail}</span>}
      </button>
      <button type="button" aria-label={`Hear ${name}`} onClick={props.onHear}>
        Hear
      </button>
    </div>
  )
}
