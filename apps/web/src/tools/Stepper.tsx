import { NumberInput } from './NumberInput.tsx'
import { within, type Range } from './toolSettings.ts'

// A number between what makes it one less and one more, which is typed too, for
// a number that is far off. The two buttons have names of their own, as
// “Slower” and “Faster”.
export function Stepper(props: {
  label: string
  value: number
  range: Range
  less: string
  more: string
  // What stands beside the number and says what it counts, as “A” before it
  // or “beats” after it.
  before?: string
  after?: string
  onNumber: (value: number) => void
}) {
  const { label, value, range, before, after, onNumber } = props
  const step = (by: number) => onNumber(within(range, value + by))
  return (
    <div className="stepper">
      <button aria-label={props.less} onClick={() => step(-1)}>
        −
      </button>
      <div>
        {before && <span>{before}</span>}
        <NumberInput
          label={label}
          value={value}
          range={range}
          onNumber={onNumber}
        />
        {after && <span>{after}</span>}
      </div>
      <button aria-label={props.more} onClick={() => step(1)}>
        +
      </button>
    </div>
  )
}
