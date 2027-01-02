import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useAppKey } from './appKeys.ts'
import { Icon } from './icons.tsx'
import { isUnderTools } from './leaving.ts'
import { OrderMenu } from './OrderMenu.tsx'
import { keyName } from './keyNames.ts'
import { Opener } from './Popover.tsx'
import { useSystemBack } from './systemBack.ts'
import { ToolsButton } from './ToolsButton.tsx'
import { useWholeRow } from './wholeRow.ts'

// What gives way where the row has no room for every word: those of Import
// and Tools at once, so that the two are alike, and then that of New.
function leastNeededWords(header: HTMLElement): Element[] {
  const newOpener = header.querySelector('[popovertarget="new-score"]')
  return newOpener ? [header, newOpener] : [header]
}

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

// The top of the library: the search with the order of what is under it, and
// the ways to everything else, in one row. The app's name is its heading: on a
// computer, where the round label and the tab say it, only a screen reader has
// it. On a phone and a tablet it is at the top beside Options, with the rest at
// the foot, the search a button that opens its box where the button is, and
// Help in Options.
export function LibraryHeader(props: {
  search: string
  onSearch: (search: string) => void
  // Whether there is more than one thing to put in an order.
  hasOrder: boolean
}) {
  const { search, onSearch } = props
  // Whether the box is open where the row has no room for it beside its
  // buttons: in their place under a finger, and elsewhere under the row. It is
  // once something is typed, as the row may lose its room.
  const [isOpen, setOpen] = useState(false)
  const header = useRef<HTMLElement>(null)
  const box = useRef<HTMLInputElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  useWholeRow(header, leastNeededWords)

  // A phone shows its keyboard only for a box that is given the focus within
  // the press that asked for it, so the box has to be there by then.
  function open() {
    flushSync(() => setOpen(true))
    box.current?.focus()
  }
  useAppKey('find', open)

  // Where the box has room in the row it stays there, and so does the keyboard,
  // as a button that is not shown takes no focus. Where the box stood in the
  // button's place, the button is back by then to take it.
  function close() {
    flushSync(() => setOpen(false))
    onSearch('')
    toggle.current?.focus()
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

  return (
    <header ref={header} className="top-line">
      <h1>Gakufu</h1>
      <div id="search" className={isOpen ? 'search is-open' : 'search'}>
        <input
          ref={box}
          type="search"
          aria-label="Search the library"
          aria-keyshortcuts="/"
          placeholder="Search"
          value={search}
          onChange={(event) => {
            setOpen(true)
            onSearch(event.target.value)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') close()
          }}
        />
        {props.hasOrder && <OrderMenu />}
        <button aria-label="Close search" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      <Opener popover="new-score" className="primary">
        <Icon name="plus" />
        <span>New</span>
      </Opener>
      <Opener popover="import" says={`Import (${keyName('Ctrl+O')})`}>
        <Icon name="import" />
        <span>Import</span>
      </Opener>
      <button
        ref={toggle}
        className="search-opener"
        aria-label="Search"
        aria-expanded={isOpen}
        aria-controls="search"
        onClick={isOpen ? close : open}
      >
        <Icon name="search" />
      </button>
      <ToolsButton hasIcon />
      <Opener popover="help" says="Help (?)">
        <Icon name="help" />
        <span>Help</span>
      </Opener>
      <Opener popover="options" says={`Options (${keyName('Ctrl+,')})`}>
        <Icon name="sliders" />
        <span>Options</span>
      </Opener>
    </header>
  )
}
