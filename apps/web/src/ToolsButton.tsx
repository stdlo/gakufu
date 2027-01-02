import { Icon } from './icons.tsx'
import { Menu, type MenuChoice } from './Menu.tsx'
import { Items, Onward } from './more/rows.tsx'
import { MORE, type Page } from './more/Sheet.tsx'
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
      document.getElementById(MORE)?.hidePopover()
      toggleToolWindow(name)
    },
  }
}

// The tools. The tuner and the metronome are windows over what is open where the
// screen has room, and the others have the whole of it.
function useTools(): MenuChoice[] {
  const { open } = useToolWindows()
  return [
    { label: 'Tuner', picture: 'tuner', ...asWindow('tuner', open) },
    {
      label: 'Metronome',
      picture: 'metronome',
      ...asWindow('metronome', open),
    },
    { label: 'Chords', picture: 'guitar', run: () => goTo('chords') },
    { label: 'Record', picture: 'microphone', run: () => goTo('record') },
  ]
}

function ToolRows() {
  return <Items items={useTools()} />
}

// The tools in the sheet about what is open.
export const TOOLS_PAGE: Page = { name: 'Tools', holds: <ToolRows /> }

export function ToolsRow() {
  return <Onward page={TOOLS_PAGE.name} detail="tuner, metronome…" />
}

// The way to the tools from the library: a menu of them for a mouse, and for a
// finger the screen that they are on.
export function ToolsButton() {
  const isByTouch = usePointer() === 'touch'
  const tools = useTools()
  if (isByTouch) {
    return (
      <button
        type="button"
        className="tool"
        aria-description="Tuner, metronome, and more"
        onClick={() => {
          location.hash = TOOLS
        }}
      >
        <Icon name="metronome" />
        <span>Tools</span>
      </button>
    )
  }
  return (
    <Menu label="Tools" className="tools-opener" items={tools}>
      <Icon name="metronome" />
      <span>Tools</span>
      <Icon name="fold" />
    </Menu>
  )
}
