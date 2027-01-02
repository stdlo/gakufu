// The search of the library, which opens where there is no room for its box beside
// the buttons, by its button, by the key that finds, or by /.

import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useAppKey } from './appKeys.ts'
import { isUnderTools } from './leaving.ts'
import { useSystemBack } from './systemBack.ts'

// Whether a key that was pressed is typed into something, or belongs to what is
// open over the library.
function isTaken({ target }: KeyboardEvent): boolean {
  const isTyped =
    target instanceof Element &&
    target.closest('input, select, textarea') !== null
  return (
    isTyped ||
    isUnderTools() ||
    document.querySelector(':popover-open, [role=menu]') !== null
  )
}

export function useSearchBox(onSearch: (search: string) => void) {
  const [isOpen, setOpen] = useState(false)
  const box = useRef<HTMLInputElement>(null)
  const opener = useRef<HTMLButtonElement>(null)

  // A phone shows its keyboard only for a box that is given the focus within
  // the press that asked for it, so the box has to be there by then.
  function open() {
    flushSync(() => setOpen(true))
    box.current?.focus()
  }
  useAppKey('find', open)

  // Where the box stood in the button's place, the button is back by then to take
  // the keyboard.
  function close() {
    flushSync(() => setOpen(false))
    onSearch('')
    opener.current?.focus()
  }
  useSystemBack(isOpen, close)

  useEffect(() => {
    const goToSearch = (event: KeyboardEvent) => {
      const isCommand = event.ctrlKey || event.metaKey || event.altKey
      if (event.key !== '/' || isCommand || isTaken(event)) return
      event.preventDefault()
      open()
    }
    window.addEventListener('keydown', goToSearch)
    return () => window.removeEventListener('keydown', goToSearch)
  }, [])

  return { isOpen, setOpen, box, opener, open, close }
}
