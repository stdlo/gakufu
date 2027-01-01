import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { Icon } from './icons.tsx'
import { useLeaving } from './leaving.ts'
import { goThroughMenu } from './menuKeys.ts'

// An item that does something once it is chosen.
export type MenuChoice = {
  label: string
  run: () => void
  // Given for each item of a menu that one is chosen from.
  isChosen?: boolean
}

// An item of a menu: a choice, or one that holds choices, which take the
// menu's place once it is chosen. The label of one that holds ends with an
// ellipsis.
export type MenuItem = MenuChoice | { label: string; holds: MenuChoice[] }

// Goes from the items an item holds to the menu's own.
const BACK = 'Back'

// A button, of three dots unless it has other words, and the menu it opens
// under itself. The menu takes
// the keyboard while it is open: the arrow keys go from item to item,
// and Escape, a choice, a press elsewhere, or Tab, which goes on from its
// button, closes it.
export function Menu(props: {
  label: string
  items: MenuItem[]
  onOpen?: () => void
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  // The items of the item that was chosen to be looked into.
  const [held, setHeld] = useState<MenuChoice[]>()

  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    // At the foot of the screen, all of the menu comes into sight and not
    // its first item alone.
    const menu = box.current?.querySelector('[role=menu]')
    menu?.scrollIntoView({ block: 'nearest' })
    const chosen = menu?.querySelector<HTMLElement>('[aria-checked=true]')
    const first = menu?.querySelector<HTMLElement>('[role^=menuitem]')
    ;(chosen ?? first)?.focus({ preventScroll: true })
  }, [open, held])

  useLeaving(box, open, close, closeToTrigger)

  function openMenu() {
    setOpen(true)
    props.onOpen?.()
  }

  function close() {
    setOpen(false)
    setHeld(undefined)
  }

  // Closing from inside the menu gives the keyboard back to its button.
  function closeToTrigger() {
    close()
    trigger.current?.focus()
  }

  function choose(item: MenuItem) {
    if ('holds' in item) return setHeld(item.holds)
    closeToTrigger()
    item.run()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Tab' && open) closeToTrigger()
    goThroughMenu(event)
  }

  return (
    <div className="menu" ref={box} onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        aria-label={props.label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : openMenu())}
      >
        {props.children ?? <Icon name="more" />}
      </button>
      {open && (
        <div role="menu" aria-label={props.label} data-lies-over="opened">
          {(held ?? props.items).map((item) => {
            const isChosen = 'holds' in item ? undefined : item.isChosen
            return (
              <button
                key={item.label}
                role={isChosen === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={isChosen}
                aria-haspopup={'holds' in item ? 'menu' : undefined}
                tabIndex={-1}
                onClick={() => choose(item)}
              >
                {item.label}
              </button>
            )
          })}
          {held && (
            <button
              role="menuitem"
              tabIndex={-1}
              onClick={() => setHeld(undefined)}
            >
              {BACK}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
