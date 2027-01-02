const FURTHEST = 11

// Moves what is shown by a semitone down or up. Between the two stands the key it
// is in, or where none is known how far it was moved, and a press there takes it
// back to where it was.
export function Transpose(props: {
  // How far it was moved, where that is known.
  semitones?: number
  // The key it is in, or what one step is.
  named?: string | undefined
  onChange: (semitones: number) => void
}) {
  const { semitones = 0, named, onChange } = props
  const moved = semitones > 0 ? `+${semitones}` : String(semitones)
  return (
    <div className="setting transpose" role="group" aria-label="Transpose">
      <span>Transpose</span>
      <div className="stepped">
        <button
          type="button"
          aria-label="Down a semitone"
          disabled={semitones <= -FURTHEST}
          onClick={() => onChange(semitones - 1)}
        >
          −
        </button>
        {semitones === 0 ? (
          <span>{named ?? moved}</span>
        ) : (
          <button
            type="button"
            aria-label={`${named ?? ''} Transposed ${moved}, reset to 0`.trim()}
            onClick={() => onChange(0)}
          >
            {named ?? moved}
          </button>
        )}
        <button
          type="button"
          aria-label="Up a semitone"
          disabled={semitones >= FURTHEST}
          onClick={() => onChange(semitones + 1)}
        >
          +
        </button>
      </div>
    </div>
  )
}
