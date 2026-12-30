import { INSTRUMENT_NAMES, INSTRUMENTS } from '../instrument.ts'

// Asks once what plays the lines of one staff, which don't say it.
export function OneStaffField(props: {
  instrument: string
  isBusy: boolean
  onInstrument: (instrument: string) => void
}) {
  return (
    <label className="field one-staff">
      <span>Lines of one staff</span>
      <select
        value={props.instrument}
        disabled={props.isBusy}
        onChange={(event) => props.onInstrument(event.target.value)}
      >
        {INSTRUMENTS.map((one) => (
          <option key={one}>{INSTRUMENT_NAMES[one]}</option>
        ))}
      </select>
    </label>
  )
}
