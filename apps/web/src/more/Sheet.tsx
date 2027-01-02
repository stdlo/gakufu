import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Icon } from '../icons.tsx'
import { keepFocus } from '../keepFocus.ts'
import { keyName } from '../keyNames.ts'
import { Opener, Popover } from '../Popover.tsx'

// The sheet at the top right of every screen, which is about what is open.
export const MORE = 'more'

// The page that the sheet is asked to open at, as the way there from its first.
let asked: string[] = []

// Opens it at its first page, or at the one that this way goes to.
export function showMore(...way: string[]): void {
  const box = document.getElementById(MORE)
  asked = way
  if (way.length > 0) box?.hidePopover()
  box?.showPopover()
}

// The button for the sheet about what is open, which is the last of every bar.
export function MoreOpener({ isOff = false }: { isOff?: boolean }) {
  return (
    <Opener
      isOff={isOff}
      popover={MORE}
      className="tool more-opener"
      label="More"
      says={`More (${keyName('Ctrl+,')})`}
      onPointerDown={keepFocus}
    >
      <Icon name="more" />
    </Opener>
  )
}

// A page one further than the sheet's first, by its name, which is also that of
// the row or the tile that goes there.
export type Page = { name: string; holds: ReactNode }

const Turning = createContext<(page: string) => void>(() => undefined)

// What goes to a page of the sheet it is called in.
export function useTurning(): (page: string) => void {
  return useContext(Turning)
}

// What ••• opens, whatever it stands on: its first page is about that, and a row
// there goes on to another page, which has the way back in its heading. It opens
// at its first page.
export function Sheet(props: {
  id: string
  // What it is about.
  title: string
  // What stands beside that.
  beside?: ReactNode
  pages: Page[]
  refusal?: ReactNode
  onOpen?: () => void
  onClose?: () => void
  children: ReactNode
}) {
  const { pages } = props
  const [way, setWay] = useState<string[]>([])
  // How often it was opened, so that nothing typed is left from the last time.
  const [times, setTimes] = useState(0)
  const first = useRef<HTMLDivElement>(null)
  // How far down each page was that the way here has left.
  const scrolled = useRef<number[]>([])
  // The page that was left to come back to this one.
  const left = useRef<string>(undefined)
  const page = pages.find(({ name }) => name === way.at(-1))

  // A page starts at its top, and the one that is come back to is as it was. The
  // keyboard goes in with it, and comes back out to its row.
  useLayoutEffect(() => {
    const body = first.current?.parentElement
    const from = left.current
    if (!body) return
    if (from === undefined) {
      if (way.length === 0) return
      body.scrollTop = 0
      body.parentElement?.querySelector<HTMLElement>('.goes-back')?.focus()
      return
    }
    left.current = undefined
    body.scrollTop = scrolled.current.pop() ?? 0
    body
      .querySelector<HTMLElement>(`[data-page="${CSS.escape(from)}"]`)
      ?.focus({ preventScroll: true })
  }, [way])

  function turn(name: string) {
    scrolled.current.push(first.current?.parentElement?.scrollTop ?? 0)
    setWay([...way, name])
  }

  return (
    <Popover
      id={props.id}
      title={page?.name ?? props.title}
      isMore
      beside={!page && props.beside}
      onBack={
        page &&
        (() => {
          left.current = page.name
          setWay(way.slice(0, -1))
        })
      }
      refusal={props.refusal}
      onOpening={() => {
        scrolled.current = asked.map(() => 0)
        setWay(asked)
        setTimes((before) => before + 1)
        asked = []
      }}
      onOpen={props.onOpen}
      onClose={props.onClose}
    >
      <Turning value={turn}>
        <div
          key={times}
          className="more-page"
          ref={first}
          hidden={page !== undefined}
        >
          {props.children}
        </div>
        {page && (
          <div className="more-page" key={page.name}>
            {page.holds}
          </div>
        )}
      </Turning>
    </Popover>
  )
}
