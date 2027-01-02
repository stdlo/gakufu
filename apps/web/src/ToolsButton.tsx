import { Icon } from './icons.tsx'
import { Menu, type MenuItem } from './Menu.tsx'
import { OPTIONS } from './Options.tsx'
import { usePointer } from './pointer.ts'
import { TOOLS } from './tools/address.ts'
import {
  hasRoomForTools,
  toggleToolWindow,
  useToolWindows,
  type ToolWindow,
} from './toolWindows.ts'

function goTo(tool: string): void {
  location.hash = `${TOOLS}/${tool}`
}

// A tool that opens as a window where the screen has room for one.
function asWindow(name: ToolWindow, open: ToolWindow[]) {
  return {
    isOn: open.includes(name),
    run: () => {
      if (!hasRoomForTools()) return goTo(name)
      // What the tool stands over is then in sight.
      document.getElementById(OPTIONS)?.hidePopover()
      toggleToolWindow(name)
    },
  }
}

// The way to the tools: on the library's top line with its sign, and at the
// foot of Options where a score, a song, or a book is open, in words. A mouse
// has a menu of them, whose tuner and metronome are windows over what is open,
// and a finger goes to the screen that they are on.
export function ToolsButton({ hasIcon = false }: { hasIcon?: boolean }) {
  const isByTouch = usePointer() === 'touch'
  const { open } = useToolWindows()
  if (isByTouch) {
    return (
      <button
        type="button"
        className={hasIcon ? 'tools-opener' : 'tool'}
        aria-description="Tuner, metronome, and more"
        onClick={() => {
          location.hash = TOOLS
        }}
      >
        {hasIcon && <Icon name="metronome" />}
        <span>Tools</span>
      </button>
    )
  }
  const items: MenuItem[] = [
    { label: 'Tuner', picture: 'tuner', ...asWindow('tuner', open) },
    {
      label: 'Metronome',
      picture: 'metronome',
      ...asWindow('metronome', open),
    },
    { label: 'Chords', picture: 'guitar', run: () => goTo('chords') },
    { label: 'Record', picture: 'microphone', run: () => goTo('record') },
  ]
  return (
    <Menu
      label="Tools"
      className={hasIcon ? 'tools-opener' : 'tool'}
      items={items}
      isOfWindow={!hasIcon}
    >
      {hasIcon && <Icon name="metronome" />}
      <span>Tools</span>
      <Icon name="fold" />
    </Menu>
  )
}
