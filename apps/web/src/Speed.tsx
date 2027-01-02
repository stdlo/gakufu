import { slidBy } from './sliding.ts'
import { FASTEST, percentOf, SLOWEST, SPEED_STEP } from './speeds.ts'

// How fast what is open is played, against its own tempo, as a row: its name,
// the slider, and how much.
export function Speed(props: {
  speed: number
  onChange: (speed: number) => void
}) {
  const { speed, onChange } = props
  const percent = percentOf(speed)
  return (
    <label className="setting speed" {...slidBy(onChange)}>
      <span>Speed</span>
      <input
        type="range"
        min={SLOWEST}
        max={FASTEST}
        step={SPEED_STEP}
        value={speed}
        aria-valuetext={percent}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="value">{percent}</span>
    </label>
  )
}
