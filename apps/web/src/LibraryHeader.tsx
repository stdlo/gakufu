import { useRef, type RefObject } from 'react'
import { FootBar } from './FootBar.tsx'
import { Icon } from './icons.tsx'
import { keyName } from './keyNames.ts'
import { OptionsOpener } from './Options.tsx'
import { OrderMenu } from './OrderMenu.tsx'
import { Opener } from './Popover.tsx'
import { useSearchBox } from './searchBox.ts'
import { ToolsButton } from './ToolsButton.tsx'
import { useWholeRow } from './wholeRow.ts'

type Searched = {
  search: string
  onSearch: (search: string) => void
  // Whether there is more than one thing to put in an order.
  hasOrder: boolean
}

// What gives way where the row has no room for every word: those of Import
// and Tools at once, so that the two are alike, and then that of New.
function leastNeededWords(header: HTMLElement): Element[] {
  const newOpener = header.querySelector('[popovertarget="new-score"]')
  return newOpener ? [header, newOpener] : [header]
}

// The box that the library is searched in, with the order of what is under it.
function SearchBox(
  props: Searched & {
    box: RefObject<HTMLInputElement | null>
    // Something is typed in it.
    onType?: () => void
    onClose: () => void
  },
) {
  return (
    <>
      <input
        ref={props.box}
        type="search"
        aria-label="Search the library"
        aria-keyshortcuts="/"
        placeholder="Search"
        value={props.search}
        onChange={(event) => {
          props.onType?.()
          props.onSearch(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') props.onClose()
        }}
      />
      {props.hasOrder && <OrderMenu />}
      <button aria-label="Close search" onClick={props.onClose}>
        <Icon name="close" />
      </button>
    </>
  )
}

// The top of the library on a computer: the search with the order of what is
// under it, and the ways to everything else, in one row. The app's name is its
// heading, and as the round label and the tab say it, only a screen reader has it.
export function LibraryHeader(props: Searched) {
  // The box is open once something is typed, as the row may lose its room.
  const { isOpen, setOpen, box, opener, open, close } = useSearchBox(
    props.onSearch,
  )
  const header = useRef<HTMLElement>(null)
  useWholeRow(header, leastNeededWords)
  return (
    <header ref={header} className="top-line">
      <h1>Gakufu</h1>
      <div id="search" className={isOpen ? 'search is-open' : 'search'}>
        <SearchBox
          {...props}
          box={box}
          onType={() => setOpen(true)}
          onClose={close}
        />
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
        ref={opener}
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

// What a finger has over the library: the app's name, and Options where it is on
// every screen.
export function LibraryTop() {
  return (
    <header className="bar top" data-bare>
      <h1 className="app-name">Gakufu</h1>
      <OptionsOpener isNamed />
    </header>
  )
}

// What it has under it: the same bar as under a score. The search stands in the
// bar's place while it is open.
export function LibraryFoot(props: Searched) {
  const { isOpen, box, opener, open, close } = useSearchBox(props.onSearch)
  const bar = (
    <FootBar label="Library">
      <button ref={opener} className="tool" onClick={open}>
        <Icon name="search" />
        <span>Search</span>
      </button>
      <Opener popover="import" className="tool">
        <Icon name="import" />
        <span>Import</span>
      </Opener>
      <ToolsButton hasIcon />
      <Opener popover="new-score" className="tool primary">
        <Icon name="plus" />
        <span>New</span>
      </Opener>
    </FootBar>
  )
  return (
    <div className="foot">
      <div className="under-score" data-over-page>
        {isOpen ? (
          <div id="search" className="cells search">
            <SearchBox {...props} box={box} onClose={close} />
          </div>
        ) : (
          bar
        )}
      </div>
    </div>
  )
}
