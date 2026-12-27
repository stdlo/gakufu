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
    <fieldset>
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

// How the app looks on this device. It opens from the bar's Options
// button as a popover, which the browser closes on Escape or a click
// outside it.
export function Options(props: {
  // On a score with a guitar: whether tablature is shown under its
  // staff, and what switches it.
  tablature?: { shown: boolean; toggle: () => void }
}) {
  const settings = useSettings()
  return (
    <div id="options" popover="auto" className="options">
      <h2>Options</h2>
      {APPEARANCE.map((setting) => (
        <Choice key={setting.key} setting={setting} settings={settings} />
      ))}
      {props.tablature && (
        <fieldset>
          <legend>This score</legend>
          <label className="check">
            <input
              type="checkbox"
              checked={props.tablature.shown}
              onChange={props.tablature.toggle}
            />
            <span>Tablature under the guitar staff</span>
          </label>
        </fieldset>
      )}
    </div>
  )
}
