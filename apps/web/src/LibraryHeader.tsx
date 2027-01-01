import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useAppKey } from './appKeys.ts'
import { Icon } from './icons.tsx'
import { isUnderTools } from './leaving.ts'
import { OrderMenu } from './OrderMenu.tsx'
import { isHandheld } from './pointer.ts'
import { Opener } from './Popover.tsx'
import { chooseSetting, useSettings } from './settings.ts'
import { ToolsButton } from './ToolsButton.tsx'
import { useWholeRow } from './wholeRow.ts'
import { KANJI_BOX, KANJI_PATH } from './wordmark/kanji.ts'

// The buttons that keep only their icons where the row has no room for their
// words, the best known icon first.
const WORDED = [
  '[popovertarget="options"]',
  '[popovertarget="import"]',
  '.tools-opener',
  '[popovertarget="new-score"]',
]

function leastNeededWords(header: HTMLElement): Element[] {
  return WORDED.map((selector) => header.querySelector(selector)).filter(
    (element) => element !== null,
  )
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

// The app's name, which a press turns between Latin letters and kanji.
function Wordmark() {
  const { wordmark } = useSettings()
  const isKanji = wordmark === '楽譜'
  // Under a finger the row is at the foot and the name is not drawn: it is
  // only the heading a screen reader reads, with nothing to press.
  if (isHandheld()) return <h1>Gakufu</h1>
  return (
    <h1>
      <button
        className="wordmark"
        lang={isKanji ? 'ja' : undefined}
        aria-description={
          isKanji ? 'Gakufu, in Latin letters' : 'Gakufu, in Japanese'
        }
        onClick={() => chooseSetting('wordmark', isKanji ? 'Gakufu' : '楽譜')}
      >
        <span aria-hidden={isKanji}>Gakufu</span>
        <svg
          viewBox={KANJI_BOX}
          role="img"
          aria-label="楽譜"
          aria-hidden={!isKanji}
        >
          <path d={KANJI_PATH} />
        </svg>
      </button>
    </h1>
  )
}

// The top of the library: the app's name, the search with the order of what is
// under it, and the ways to everything else, in one row. On a phone the search
// is a button that opens its box where the button is, and Help is in Options.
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
    <header ref={header}>
      <Wordmark />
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
        <span>New score</span>
      </Opener>
      <Opener popover="import">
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
      <Opener popover="help">
        <Icon name="help" />
        <span>Help</span>
      </Opener>
      <Opener popover="options">
        <Icon name="sliders" />
        <span>Options</span>
      </Opener>
    </header>
  )
}
