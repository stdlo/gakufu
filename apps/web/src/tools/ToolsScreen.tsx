import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
} from 'react'
import { Help, useHelpEntries } from '../HelpPopover.tsx'
import { Icon } from '../icons.tsx'
import { keepFocus } from '../keepFocus.ts'
import { Options, OptionsOpener } from '../Options.tsx'
import { Opener } from '../Popover.tsx'
import { TOOLS } from './address.ts'
import { Metronome, MetronomeSettings } from './Metronome.tsx'
import { Record } from './record/Record.tsx'
import { chooseForTools, getToolSettings } from './toolSettings.ts'
import { Tuner, TunerSettings } from './Tuner.tsx'

type ToolShown = {
  // Its address, after that of the tools.
  path: string
  name: string
  Screen: ComponentType
  // What it gives Options.
  Settings: ComponentType
}

const TUNER: ToolShown = {
  path: 'tuner',
  name: 'Tuner',
  Screen: Tuner,
  Settings: TunerSettings,
}

// Every tool there is, in the order of the bar.
const ALL: ToolShown[] = [
  TUNER,
  {
    path: 'metronome',
    name: 'Metronome',
    Screen: Metronome,
    Settings: MetronomeSettings,
  },
  {
    path: 'record',
    name: 'Record',
    Screen: Record,
    // Its click is the metronome's.
    Settings: MetronomeSettings,
  },
]

function subscribe(listener: () => void): () => void {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

function toolAt(path: string): ToolShown | undefined {
  return ALL.find((tool) => tool.path === path)
}

// The tool the address names, or else the one that was used last.
function toolShown(): ToolShown {
  const path = location.hash.slice(TOOLS.length + 1)
  return toolAt(path) ?? toolAt(getToolSettings().tool) ?? TUNER
}

// A press on a tool's button leaves the keyboard to the tool, where Space starts
// and stops it, and takes what was typed in a field first.
function leaveFocus(event: React.PointerEvent): void {
  const { target } = event
  if (!(target instanceof Element) || !target.closest('main button')) return
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur()
  }
  keepFocus(event)
}

// The tools, one at a time, over whatever was open, which is there again as it
// was once they are left. `from` is where that is, or nothing where the page
// was opened at a tool.
export function ToolsScreen({ from }: { from: string | undefined }) {
  const tool = useSyncExternalStore(subscribe, toolShown)
  const screen = useRef<HTMLDivElement>(null)
  const [refusal, setRefusal] = useState<string>()
  const { Entries, fetchEntries } = useHelpEntries(setRefusal)

  useEffect(() => {
    // What was open over the screen under them would be open again after.
    for (const open of document.querySelectorAll<HTMLElement>(
      '.popover:popover-open',
    )) {
      open.hidePopover()
    }
    screen.current?.focus()
    const before = document.title
    return () => {
      document.title = before
    }
  }, [])

  useEffect(() => {
    document.title = `${tool.name} · Gakufu`
  }, [tool])

  const { Screen, Settings } = tool
  return (
    <div
      className="tools-screen"
      ref={screen}
      tabIndex={-1}
      onPointerDown={leaveFocus}
    >
      <header className="bar top">
        <a
          className="tool"
          href={from ?? '#/'}
          aria-label="Back"
          title="Back"
          onClick={(event) => {
            if (from === undefined) return
            event.preventDefault()
            history.back()
          }}
        >
          <Icon name="back" />
        </a>
        <div className="segmented" role="group" aria-label="Tools">
          {ALL.map(({ path, name }) => (
            <button
              key={path}
              aria-pressed={path === tool.path}
              onClick={() => {
                chooseForTools({ tool: path })
                location.replace(`${TOOLS}/${path}`)
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <Opener popover="help" className="tool" title="Help">
          <Icon name="help" />
          <span>Help</span>
        </Opener>
        <OptionsOpener isNamed />
      </header>
      <Screen key={tool.path} />
      <Options own={{ name: tool.name, holds: <Settings /> }} />
      <Help
        Entries={Entries}
        refusal={
          refusal && (
            <p className="problem" role="alert">
              {refusal}
            </p>
          )
        }
        onOpen={() => {
          setRefusal(undefined)
          fetchEntries()
        }}
      />
    </div>
  )
}
