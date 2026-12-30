import type { Reading } from './shown.ts'

// The names that fit some notes, to pick one from, where more than one does.
export function ChordNames(props: {
  reading: Reading
  onPick: (name: number) => void
}) {
  const { names, chord } = props.reading
  if (names.length < 2) return null
  return (
    <div className="names" role="group" aria-label="Names that fit">
      {names.map(({ name }, index) => (
        <button
          key={name}
          aria-pressed={name === chord?.name}
          onClick={() => props.onPick(index)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
