import { useId, useState, type ReactNode } from 'react'
import { AppOptions } from './AppOptions.tsx'
import { BUILD_NAME } from './buildName.ts'
import { Changelog } from './Changelog.tsx'
import { Icon } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import { NewsMark } from './NewsMark.tsx'
import { Place } from './Place.tsx'
import { usePointer } from './pointer.ts'
import { Opener, Popover } from './Popover.tsx'
import { SourceLink } from './SourceLink.tsx'

export const OPTIONS = 'options'

// What is open gives Options a part of its own: what that is called, as “This
// score”, and what is in it.
export type OwnOptions = { name: string; holds: ReactNode }

// The button for Options, which is the last of every bar.
export function OptionsOpener(props: {
  // Whether its name is on it, or only its sign.
  isNamed: boolean
  // Its name and its key, where it has one.
  says?: string
  isOff?: boolean
}) {
  return (
    <Opener
      isOff={props.isOff ?? false}
      popover={OPTIONS}
      className="tool options-opener"
      label={props.isNamed ? undefined : 'Options'}
      says={props.says}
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

// The two parts, each behind its tab. Both are laid out in one place, as high
// as the higher, so that nothing outside them moves from one to the other. A low
// screen has the one that is on alone.
function Parts(props: {
  own: OwnOptions
  isOnApp: boolean
  onTurn: (toApp: boolean) => void
}) {
  const { own, isOnApp, onTurn } = props
  const id = useId()
  const parts = [
    { ...own, isApp: false },
    {
      name: 'Gakufu',
      holds: <AppOptions isInSight={isOnApp} />,
      isApp: true,
    },
  ].map((part, index) => ({
    ...part,
    isOn: part.isApp === isOnApp,
    tab: `${id}-tab-${index}`,
    panel: `${id}-panel-${index}`,
  }))

  function onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    const toApp = TO_APP[event.key]?.(isOnApp)
    if (toApp === undefined) return
    event.preventDefault()
    onTurn(toApp)
    document.getElementById(parts[toApp ? 1 : 0]?.tab ?? '')?.focus()
  }

  return (
    <>
      <div
        role="tablist"
        aria-label="Options for"
        className="tabs"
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
            onClick={() => onTurn(isApp)}
          >
            {name}
          </button>
        ))}
      </div>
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
    </>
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
// app's alone. A choice shows on the page behind at once. At its foot, under
// both parts, is what the app itself is: its build, its source, and the
// licences of what is in it.
export function Options(props: {
  own?: OwnOptions
  // What stands beside the app's own at the foot: the way to the tools, and what
  // a finger's bars have no button for.
  ways?: ReactNode
  refusal?: ReactNode
  onOpen?: () => void
  onClose?: () => void
}) {
  const { own, ways } = props
  const [isOnApp, setOnApp] = useState(false)
  return (
    <>
      <Popover
        id={OPTIONS}
        title="Options"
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
        {own ? (
          <Parts
            own={own}
            isOnApp={isOnApp}
            onTurn={(toApp) => {
              toStart()
              setOnApp(toApp)
            }}
          />
        ) : (
          <div className="part">
            <AppOptions isInSight />
          </div>
        )}
        <footer>
          {ways && <div className="actions ways">{ways}</div>}
          <span className="build">
            Gakufu,{' '}
            <Opener popover="changelog" says="What changed">
              build {BUILD_NAME} <NewsMark />
            </Opener>
          </span>
          <SourceLink />
          <a href="licences.txt" target="_blank">
            Licences
          </a>
        </footer>
      </Popover>
      <Changelog />
      <Place standsUnder={OPTIONS} />
    </>
  )
}
