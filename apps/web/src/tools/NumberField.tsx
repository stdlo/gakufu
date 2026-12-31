import { within, type Range } from './toolSettings.ts'

// A number that is taken as the field is left, or at Enter, at the nearest end
// of its range where it is past it. What is no number leaves it as it was.
export function NumberField(props: {
  label: string
  value: number
  range: Range
  onNumber: (value: number) => void
}) {
  const { label, value, range, onNumber } = props
  return (
    <label className="field">
      <span>{label}</span>
      <input
        key={value}
        defaultValue={value}
        inputMode="numeric"
        autoComplete="off"
        onBlur={({ currentTarget }) => {
          const typed = Number.parseFloat(currentTarget.value.replace(',', '.'))
          const taken = Number.isNaN(typed) ? value : within(range, typed)
          currentTarget.value = String(taken)
          if (taken !== value) onNumber(taken)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </label>
  )
}
