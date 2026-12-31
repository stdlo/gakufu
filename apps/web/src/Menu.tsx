import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { Icon } from './icons.tsx'
import { useLeaving } from './leaving.ts'

export type MenuItem = {
  label: string
  run: () => void
  // Given for each item of a menu that one is chosen from.
  isChosen?: boolean
}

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
  }, [open])

  useLeaving(box, open, close, closeToTrigger)

  function openMenu() {
    setOpen(true)
    props.onOpen?.()
  }

  function close() {
    setOpen(false)
  }

  // Closing from inside the menu gives the keyboard back to its button.
  function closeToTrigger() {
    close()
    trigger.current?.focus()
  }

  function choose(item: MenuItem) {
    closeToTrigger()
    item.run()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Tab' && open) closeToTrigger()
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = [...event.currentTarget.querySelectorAll('[role^=menuitem]')]
    const at = items.findIndex((item) => item === document.activeElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    const next = items[(at + step + items.length) % items.length]
    if (next instanceof HTMLElement) next.focus()
  }

  return (
    <div className="menu" ref={box} onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        aria-label={props.label}
        title={props.children ? undefined : 'More'}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : openMenu())}
      >
        {props.children ?? <Icon name="more" />}
      </button>
      {open && (
        <div role="menu" aria-label={props.label}>
          {props.items.map((item) => (
            <button
              key={item.label}
              role={item.isChosen === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={item.isChosen}
              tabIndex={-1}
              onClick={() => choose(item)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
