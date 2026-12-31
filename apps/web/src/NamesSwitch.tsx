import { chooseSetting, useSettings } from './settings.ts'
import { keepFocus } from './keepFocus.ts'

// Whether the names of the notes are written on the neck and the keys.
export function NamesSwitch() {
  const isOn = useSettings().panelNames === 'shown'
  return (
    <button
      aria-pressed={isOn}
      title="Names of the notes"
      onPointerDown={keepFocus}
      onClick={() => chooseSetting('panelNames', isOn ? 'hidden' : 'shown')}
    >
      Names
    </button>
  )
}
