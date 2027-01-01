import { useRef, type ToggleEvent } from 'react'
import type { Side } from './desk.ts'
import { Icon, type IconName } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import { goThroughMenu } from './menuKeys.ts'

export type At = Side | 'float'

// Something chosen about what a window shows: on or off, or with no `isOn`
// something that is done.
export type WindowSetting = {
  label: string
  icon: IconName
  isOn?: boolean
  run: () => void
}

const PLACES: Record<At, { label: string; icon: IconName }> = {
  left: { label: 'Left', icon: 'panelLeft' },
  bottom: { label: 'Bottom', icon: 'panelFoot' },
  right: { label: 'Right', icon: 'panel' },
  float: { label: 'Float', icon: 'float' },
}

// How a window that can be moved stands, and what the menu does about it.
export type Standing = {
  at: At
  // Where it can stand, in the order that the menu has them.
  offered: readonly At[]
  // Whether it is as large as what is in it needs, and no size by hand.
  isFitting: boolean
  putAt: (at: At) => void
  fit: () => void
}

// Puts the menu under its button, or over one in the lower half of the screen.
function placeAt(menu: HTMLElement, button: DOMRect): void {
  const { top, bottom, right } = button
  menu.toggleAttribute('data-over', top + bottom > window.innerHeight)
  menu.style.setProperty('--opener-top', `${top}px`)
  menu.style.setProperty('--opener-bottom', `${bottom}px`)
  menu.style.setProperty('--opener-right', `${right}px`)
}

// The three dots on a window's title, and their menu: where the window stands,
// as a picture of each place, and under that what is chosen about what it
// shows. A setting that is on or off leaves it open for the next one.
export function WindowMenu(props: {
  id: string
  // With none, the window can't be moved.
  standing: Standing | undefined
  settings: WindowSetting[]
}) {
  const { id, standing, settings } = props
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  const choose = (run: () => void) => () => {
    menu.current?.hidePopover()
    run()
  }

  function onToggle({ newState }: ToggleEvent) {
    if (newState !== 'open') return
    const chosen = menu.current?.querySelector<HTMLElement>(
      '[role=menuitemradio][aria-checked=true]',
    )
    const first = menu.current?.querySelector<HTMLElement>('[role^=menuitem]')
    ;(chosen ?? first)?.focus()
  }

  return (
    <>
      <button
        ref={button}
        className="tool window-more"
        popoverTarget={id}
        aria-haspopup="menu"
        aria-label="Dock and settings"
        onPointerDown={keepFocus}
      >
        <Icon name="more" />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="menu"
        aria-label="Dock and settings"
        className="window-menu"
        data-lies-over="top"
        onBeforeToggle={({ newState, currentTarget }) => {
          const from = button.current?.getBoundingClientRect()
          if (newState === 'open' && from) placeAt(currentTarget, from)
        }}
        onToggle={onToggle}
        onKeyDown={(event) => {
          if (event.key === 'Tab') menu.current?.hidePopover()
          goThroughMenu(event, true)
        }}
      >
        {standing && (
          <>
            <div role="group" aria-label="Dock" className="places">
              {standing.offered.map((at) => (
                <button
                  key={at}
                  role="menuitemradio"
                  aria-checked={at === standing.at}
                  tabIndex={-1}
                  onClick={choose(() => standing.putAt(at))}
                >
                  <Icon name={PLACES[at].icon} />
                  <span>{PLACES[at].label}</span>
                </button>
              ))}
            </div>
            <button
              role="menuitem"
              tabIndex={-1}
              aria-disabled={standing.isFitting || undefined}
              aria-description={
                standing.isFitting ? 'It fits already' : undefined
              }
              onClick={choose(standing.fit)}
            >
              <Icon name="fit" />
              <span>Fit to what is in it</span>
            </button>
          </>
        )}
        {settings.map(({ label, icon, isOn, run }) => (
          <button
            key={label}
            role={isOn === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={isOn}
            tabIndex={-1}
            onClick={isOn === undefined ? choose(run) : run}
          >
            <Icon name={icon} />
            <span>{label}</span>
            {isOn && <Icon name="check" />}
          </button>
        ))}
      </div>
    </>
  )
}
