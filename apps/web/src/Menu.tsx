import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from './icons.tsx'

export type MenuItem = {
  label: string
  run: () => void
  // Asked instead of running at the first press, for what can't be
  // taken back.
  confirm?: string
}

// A three-dot button and the menu it opens under itself. The menu takes
// the keyboard while it is open: the arrow keys go from item to item,
// and Escape, a choice, a press elsewhere, or the focus leaving closes
// it.
export function Menu(props: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState<string>()
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    box.current?.querySelector<HTMLButtonElement>('[role=menuitem]')?.focus()
    // A press anywhere else closes the menu, wherever the focus is.
    const pressOutside = (event: PointerEvent) => {
      const isInside =
        event.target instanceof Node && box.current?.contains(event.target)
      if (!isInside) close()
    }
    document.addEventListener('pointerdown', pressOutside)
    return () => document.removeEventListener('pointerdown', pressOutside)
  }, [open])

  function close() {
    setOpen(false)
    setConfirming(undefined)
  }

  // Closing from inside the menu gives the keyboard back to its button.
  function closeToTrigger() {
    close()
    trigger.current?.focus()
  }

  function choose(item: MenuItem) {
    if (item.confirm && confirming !== item.label) {
      return setConfirming(item.label)
    }
    closeToTrigger()
    item.run()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && open) {
      event.stopPropagation()
      return closeToTrigger()
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = [...event.currentTarget.querySelectorAll('[role=menuitem]')]
    const at = items.findIndex((item) => item === document.activeElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    const next = items[(at + step + items.length) % items.length]
    if (next instanceof HTMLElement) next.focus()
  }

  return (
    <div
      className="menu"
      ref={box}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        // The focus going to something else on the page closes the menu.
        // A blur to nowhere does not: Safari gives a tapped button no
        // focus, so a tap on one of the menu's own items looks like that,
        // and closing here would take the item away before its click.
        const next = event.relatedTarget
        if (next instanceof Node && !event.currentTarget.contains(next)) {
          close()
        }
      }}
    >
      <button
        ref={trigger}
        aria-label={props.label}
        title="More"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name="more" />
      </button>
      {open && (
        <div role="menu" aria-label={props.label}>
          {props.items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              className={item.confirm ? 'danger' : undefined}
              onClick={() => choose(item)}
            >
              {confirming === item.label ? item.confirm : item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
