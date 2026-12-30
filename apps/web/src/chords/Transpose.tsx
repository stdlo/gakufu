const FURTHEST = 11

type Props = { semitones: number; onChange: (semitones: number) => void }

// Moves what is shown, and says how far it is moved.
export function Transpose({ semitones, onChange }: Props) {
  const moved = semitones > 0 ? `+${semitones}` : String(semitones)
  return (
    <div className="transpose" role="group" aria-label="Transpose">
      <span className="detail">Transpose</span>
      <button
        aria-label="Down a semitone"
        disabled={semitones <= -FURTHEST}
        onClick={() => onChange(semitones - 1)}
      >
        −
      </button>
      <button
        aria-label={`Transposed ${moved}, reset to 0`}
        disabled={semitones === 0}
        onClick={() => onChange(0)}
      >
        {moved}
      </button>
      <button
        aria-label="Up a semitone"
        disabled={semitones >= FURTHEST}
        onClick={() => onChange(semitones + 1)}
      >
        +
      </button>
    </div>
  )
}
