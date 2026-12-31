import {
  chooseLies,
  chooseSide,
  type Dock,
  type Lies,
  type Side,
} from './dock.ts'
import { Icon, type IconName } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'

const SIDES: { side: Side; icon: IconName; label: string }[] = [
  { side: 'left', icon: 'panelLeft', label: 'On the left' },
  { side: 'bottom', icon: 'panelBottom', label: 'At the bottom' },
  { side: 'right', icon: 'panelRight', label: 'On the right' },
]

// Where the panel stands, each side as a picture of it, and whether it covers
// the music there or takes room from it. Beside a page whose desk has the room
// it does neither, and there is no more to choose.
export function DockChoice({ dock }: { dock: Dock }) {
  const isUnder = dock.side === 'bottom'
  const ways: { lies: Lies; text: string; label: string }[] = [
    { lies: 'over', text: 'Over', label: 'Over the music' },
    {
      lies: 'beside',
      text: isUnder ? 'Under' : 'Beside',
      label: isUnder ? 'Under the music' : 'Beside the music',
    },
  ]
  return (
    <>
      {dock.canMove && (
        <div className="segmented" role="group" aria-label="Side">
          {SIDES.map(({ side, icon, label }) => (
            <button
              key={side}
              aria-label={label}
              aria-pressed={dock.side === side}
              title={label}
              onPointerDown={keepFocus}
              onClick={() => chooseSide(side)}
            >
              <Icon name={icon} />
            </button>
          ))}
        </div>
      )}
      {dock.lies !== 'clear' && (
        <div className="segmented" role="group" aria-label="Room">
          {ways.map(({ lies, text, label }) => (
            <button
              key={lies}
              aria-label={label}
              aria-pressed={dock.lies === lies}
              title={label}
              onPointerDown={keepFocus}
              onClick={() => chooseLies(lies)}
            >
              {text}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
