// A field that takes what was typed as it is left, or at Enter, with no button
// to press after it. One that has to say something is as it was once it is
// left empty.
export function TypedField(props: {
  label: string
  value: string
  isNeeded: boolean
  title?: string | undefined
  placeholder?: string
  inputMode?: 'numeric'
  onTyped: (typed: string) => void
  // Says why nothing can be typed in it now, where that is so.
  refuse?: (() => void) | undefined
}) {
  const { label, value, isNeeded, onTyped, refuse, ...field } = props
  return (
    <label className="field">
      <span>{label}</span>
      <input
        key={value}
        {...field}
        defaultValue={value}
        autoComplete="off"
        readOnly={refuse !== undefined}
        onClick={refuse}
        onBlur={({ currentTarget }) => {
          const typed = currentTarget.value.trim()
          if (isNeeded && !typed) currentTarget.value = value
          else if (typed !== value) onTyped(typed)
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          if (refuse) refuse()
          else event.currentTarget.blur()
        }}
      />
    </label>
  )
}
