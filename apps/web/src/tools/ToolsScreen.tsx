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
import { isInTools, PLAYED_IN, TOOLS } from './address.ts'
import { Metronome, MetronomeSettings } from './Metronome.tsx'
import { PlayedIn } from './record/PlayedIn.tsx'
import { getPlayedIn } from './record/playedIn.ts'
import { Record } from './record/Record.tsx'
import { chooseForTools, getToolSettings } from './toolSettings.ts'
import { Tuner, TunerSettings } from './Tuner.tsx'

type ToolShown = {
  // Its address, after that of the tools.
  path: string
  name: string
  // Told `onBusy` while it is at something that is only stopped or left.
  Screen: ComponentType<{ onBusy: (isBusy: boolean) => void }>
  // What it gives Options.
  Settings: ComponentType
}

const TUNER: ToolShown = {
  path: 'tuner',
  name: 'Tuner',
  Screen: Tuner,
  Settings: TunerSettings,
}

const RECORD: ToolShown = {
  path: 'record',
  name: 'Record',
  Screen: Record,
  // Its click is the metronome's.
  Settings: MetronomeSettings,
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
  RECORD,
]

// The tool stays as it is while the tools are left.
function subscribe(listener: () => void): () => void {
  const onHash = () => {
    if (isInTools(location.hash)) listener()
  }
  window.addEventListener('hashchange', onHash)
  return () => window.removeEventListener('hashchange', onHash)
}

function toolAt(path: string): ToolShown | undefined {
  return ALL.find((tool) => tool.path === path)
}

// The tool the address names, or else the one that was used last. A take that was
// played into a score is among Record's once that score is gone.
function toolShown(): ToolShown {
  if (location.hash === PLAYED_IN) return RECORD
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
  const [playedIn] = useState(() =>
    location.hash === PLAYED_IN ? getPlayedIn() : undefined,
  )
  const screen = useRef<HTMLDivElement>(null)
  const [refusal, setRefusal] = useState<string>()
  const { Entries, fetchEntries } = useHelpEntries(setRefusal)
  const [isBusy, setBusy] = useState(false)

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
    document.title = `${playedIn ? 'Play in' : tool.name} · Gakufu`
  }, [tool, playedIn])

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
        {playedIn ? (
          <h1>Play in</h1>
        ) : (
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
        )}
        <Opener popover="help" className="tool" title="Help" isOff={isBusy}>
          <Icon name="help" />
          <span>Help</span>
        </Opener>
        <OptionsOpener isNamed isOff={isBusy} />
      </header>
      {playedIn ? (
        <PlayedIn playedIn={playedIn} />
      ) : (
        <Screen key={tool.path} onBusy={setBusy} />
      )}
      <Options
        {...(!playedIn && { own: { name: tool.name, holds: <Settings /> } })}
      />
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
