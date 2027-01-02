import { useId, useState, type ReactNode } from 'react'
import { AppOptions } from './AppOptions.tsx'
import { Changelog } from './Changelog.tsx'
import { Icon } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import { keyName } from './keyNames.ts'
import { Place } from './Place.tsx'
import { usePointer } from './pointer.ts'
import { Opener, Popover } from './Popover.tsx'

export const OPTIONS = 'options'

export function showOptions(): void {
  document.getElementById(OPTIONS)?.showPopover()
}

// What is open gives Options a part of its own: what that is called, as “This
// score”, and what is in it.
export type OwnOptions = { name: string; holds: ReactNode }

// The button for Options, which is the last of every bar.
export function OptionsOpener(props: {
  // Whether its name is on it, or only its sign.
  isNamed: boolean
  isOff?: boolean
}) {
  return (
    <Opener
      isOff={props.isOff ?? false}
      popover={OPTIONS}
      className="tool options-opener"
      label={props.isNamed ? undefined : 'Options'}
      says={`Options (${keyName('Ctrl+,')})`}
      onPointerDown={keepFocus}
    >
      <Icon name="sliders" />
      {props.isNamed && <span>Options</span>}
    </Opener>
  )
}

// What a key does on the tabs: whether it goes to the app's, from the one that
// is on.
const TO_APP: Record<string, (isOnApp: boolean) => boolean> = {
  ArrowLeft: (isOnApp) => !isOnApp,
  ArrowRight: (isOnApp) => !isOnApp,
  Home: () => false,
  End: () => true,
}

// The two parts: what is open, and the app. Each has a tab in the heading,
// and both are laid out in one place, as high as the higher, so that nothing
// outside them moves from one to the other. A low screen has the one that is on
// alone.
function useParts(own: OwnOptions | undefined, isOnApp: boolean) {
  const id = useId()
  if (!own) return []
  return [
    { ...own, isApp: false },
    { name: 'Gakufu', holds: <AppOptions isInSight={isOnApp} />, isApp: true },
  ].map((part, index) => ({
    ...part,
    isOn: part.isApp === isOnApp,
    tab: `${id}-tab-${index}`,
    panel: `${id}-panel-${index}`,
  }))
}

type Part = ReturnType<typeof useParts>[number]

// The tabs of the parts, joined into one choice.
function Tabs(props: { parts: Part[]; onTurn: (toApp: boolean) => void }) {
  const { parts, onTurn } = props
  const isOnApp = parts.some(({ isApp, isOn }) => isApp && isOn)

  function onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    const toApp = TO_APP[event.key]?.(isOnApp)
    if (toApp === undefined) return
    event.preventDefault()
    onTurn(toApp)
    document.getElementById(parts[toApp ? 1 : 0]?.tab ?? '')?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label="Options for"
      className="segmented tabs"
      onKeyDown={onKeyDown}
    >
      {parts.map(({ name, isApp, isOn, tab, panel }) => (
        <button
          key={tab}
          type="button"
          role="tab"
          id={tab}
          aria-selected={isOn}
          aria-controls={panel}
          tabIndex={isOn ? 0 : -1}
          data-starts={isOn || undefined}
          onClick={() => onTurn(isApp)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

// On a low screen the two parts scroll as one, which is then at the start of
// the part that comes into sight.
function toStart(): void {
  document
    .getElementById(OPTIONS)
    ?.querySelector('.popover-body')
    ?.scrollTo(0, 0)
}

// Help, and with it what else is given, for a finger, whose bars have no room for
// them.
export function WaysByTouch({ children }: { children?: ReactNode }) {
  if (usePointer() !== 'touch') return null
  return (
    <>
      <Opener popover="help" className="tool">
        Help
      </Opener>
      {children}
    </>
  )
}

// The one panel for what is open and for the app, which every Options button
// opens, on the part of what is open. That is given to it, and it knows nothing
// of what kinds there are. With nothing open, as in the library, it has the
// app's alone. A choice shows on the page behind at once. What the app itself
// is stands last in the app's part, and at the foot, under both parts, are the
// ways to what the bars have no button for.
export function Options(props: {
  own?: OwnOptions
  // What stands at the foot: the way to the tools, and what a finger's bars
  // have no button for.
  ways?: ReactNode
  refusal?: ReactNode
  onOpen?: () => void
  onClose?: () => void
}) {
  const { ways } = props
  const [isOnApp, setOnApp] = useState(false)
  const parts = useParts(props.own, isOnApp)
  return (
    <>
      <Popover
        id={OPTIONS}
        title="Options"
        beside={
          parts.length > 0 && (
            <Tabs
              parts={parts}
              onTurn={(toApp) => {
                toStart()
                setOnApp(toApp)
              }}
            />
          )
        }
        refusal={props.refusal}
        onOpen={() => {
          toStart()
          props.onOpen?.()
        }}
        onClose={() => {
          setOnApp(false)
          props.onClose?.()
        }}
      >
        {parts.length > 0 ? (
          <div className="parts">
            {parts.map(({ holds, isOn, tab, panel }) => (
              <div
                key={panel}
                role="tabpanel"
                id={panel}
                aria-labelledby={tab}
                className="part"
                data-off={isOn ? undefined : ''}
              >
                {holds}
              </div>
            ))}
          </div>
        ) : (
          <div className="part">
            <AppOptions isInSight />
          </div>
        )}
        {ways && <footer className="ways">{ways}</footer>}
      </Popover>
      <Changelog />
      <Place standsUnder={OPTIONS} />
    </>
  )
}
