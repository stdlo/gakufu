import { useId } from 'react'

// A setting that is on or off, as a row: its name at the left and a switch at
// the right.
export function Switch(props: {
  name: string
  isOn: boolean
  // Which setting it is, for what reads the page.
  setting?: string
  isOff?: boolean
  onTurn: (isOn: boolean) => void
}) {
  return (
    <label className="setting" data-setting={props.setting}>
      <span>{props.name}</span>
      <input
        type="checkbox"
        role="switch"
        checked={props.isOn}
        disabled={props.isOff}
        onChange={(event) => props.onTurn(event.target.checked)}
      />
    </label>
  )
}

// A setting with a few answers, joined into one control, of which one is
// chosen.
export function Choice<Answer extends string>(props: {
  name: string
  setting: string
  answers: readonly Answer[]
  chosen: Answer
  names: Record<Answer, string>
  onChoose: (answer: Answer) => void
}) {
  const id = useId()
  return (
    <div className="setting choice" data-setting={props.setting}>
      <span id={id}>{props.name}</span>
      <div className="segmented" role="radiogroup" aria-labelledby={id}>
        {props.answers.map((answer) => (
          <label key={answer}>
            <input
              type="radio"
              name={props.setting}
              checked={props.chosen === answer}
              onChange={() => props.onChoose(answer)}
            />
            <span>{props.names[answer]}</span>
          </label>
        ))}
      </div>
    </div>
  )
}
