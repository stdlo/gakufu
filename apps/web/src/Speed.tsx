import { slidBy } from './sliding.ts'

// How fast what is open is played, against its own tempo, as a row: its name,
// the slider, and how much.
export const SLOWEST = 0.4
export const FASTEST = 1.5
export const SPEED_STEP = 0.05

export function percentOf(speed: number): string {
  return `${Math.round(speed * 100)}%`
}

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
