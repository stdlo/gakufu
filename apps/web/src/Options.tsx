import type { ReactNode } from 'react'
import { Popover } from './Popover.tsx'
import {
  CHOICES,
  chooseSetting,
  useSettings,
  type Settings,
} from './settings.ts'

type Setting = { key: keyof Settings; label: string; names: string[] }

// Each setting with its label and the name shown for each of its
// choices, in the order `CHOICES` lists them.
const APPEARANCE: Setting[] = [
  { key: 'look', label: 'Style', names: ['Label', 'Plain'] },
  { key: 'theme', label: 'Theme', names: ['System', 'Light', 'Dark'] },
  {
    key: 'accent',
    label: 'Colour',
    names: ['Vermilion', 'Blue', 'Teal', 'Violet', 'Rose', 'Amber'],
  },
  { key: 'paper', label: 'Paper', names: ['White', 'Cream'] },
  {
    key: 'scoreSize',
    label: 'Music size',
    names: ['Small', 'Medium', 'Large'],
  },
  { key: 'density', label: 'Buttons', names: ['Roomy', 'Compact'] },
  {
    key: 'measureNumbers',
    label: 'Measure numbers',
    names: ['Shown', 'Hidden'],
  },
  {
    key: 'octaveMarks',
    label: 'The 8 on a guitar or recorder clef',
    names: ['Shown', 'Hidden'],
  },
  {
    key: 'hints',
    label: 'Key hints at the bottom',
    names: ['Shown', 'Hidden'],
  },
]

function Choice(props: { setting: Setting; settings: Settings }) {
  const { key, label, names } = props.setting
  const choices: readonly string[] = CHOICES[key]
  return (
    <fieldset data-setting={key}>
      <legend>{label}</legend>
      <div className="segmented">
        {choices.map((choice, index) => (
          <label key={choice}>
            <input
              type="radio"
              name={key}
              checked={props.settings[key] === choice}
              onChange={() => chooseSetting(key, choice)}
            />
            <span>{names[index]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

// How the app looks on this device, and at the foot which build it is and
// the licences of what is in it. It opens from an Options button.
export function Options(props: {
  // With a score open, what can be shown under the staff of the part the
  // selection is in.
  rows?: { label: string; shown: boolean; toggle: () => void }[]
  // The score's other settings, which come after those.
  children?: ReactNode
  refusal?: ReactNode
  onOpen?: () => void
  onClose?: () => void
}) {
  const settings = useSettings()
  return (
    <Popover
      id="options"
      title="Options"
      refusal={props.refusal}
      onOpen={props.onOpen}
      onClose={props.onClose}
    >
      {props.rows && (
        <fieldset>
          <legend>This score</legend>
          {props.rows.map(({ label, shown, toggle }) => (
            <label key={label} className="check">
              <input type="checkbox" checked={shown} onChange={toggle} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
      )}
      {props.children}
      {APPEARANCE.map((setting) => (
        <Choice key={setting.key} setting={setting} settings={settings} />
      ))}
      <p className="detail">
        Gakufu, build {__BUILD__}
        <a href="licences.txt" target="_blank">
          Licences of what it is made with
        </a>
      </p>
    </Popover>
  )
}
