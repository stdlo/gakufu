import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react'
import { Icon, type IconName } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import { useLeaving } from './leaving.ts'
import { goThroughMenu } from './menuKeys.ts'
import { asksForOwnMenu } from './ownMenu.ts'
import './menu.css'

// An item that does something once it is chosen.
export type MenuChoice = {
  label: string
  run: () => void
  // Given for each item of a menu that one is chosen from.
  isChosen?: boolean
  // Whether it is in force, for one that is on or off.
  isOn?: boolean | undefined
  // Whether the menu is left open for the next one.
  staysOpen?: boolean
  // Why it does nothing now.
  idle?: string | undefined
  // A picture of what it does or puts on the page, before its name.
  picture?: MenuPicture
  // Its key, as the app names keys, at the end of its line.
  keys?: string | undefined
  // Whether it stands apart from what is over it, as what takes away does.
  isApart?: boolean
  // Whether a sheet has it among the tiles at its top, and not as a row.
  isTile?: boolean
}

type MenuPicture = IconName | ReactElement

// An item's picture, which its name says already.
export function PictureOfItem({ picture }: { picture: MenuPicture }) {
  return (
    <span className="menu-picture" aria-hidden>
      {typeof picture === 'string' ? <Icon name={picture} /> : picture}
    </span>
  )
}

// An item of a menu: a choice, one that holds choices, which take the menu's
// place once it is chosen, or a few choices side by side, as a picture each.
export type MenuItem =
  | MenuChoice
  | {
      label: string
      picture?: MenuPicture
      isTile?: boolean
      holds: MenuChoice[]
    }
  | { label: string; across: MenuChoice[] }

// An item that a sheet has too, which has no choices side by side.
export type SheetItem = Exclude<MenuItem, { across: unknown }>

// Where a menu opens away from a button: at the pointer of a right click.
export type MenuPoint = { x: number; y: number }

// Opens a menu that has a button at a point instead.
export type MenuAtPoint = { openAt: (point: MenuPoint) => void }

// Goes from the items an item holds to the menu's own.
const BACK = 'Back'
// How near an edge of the window a menu over everything comes, and how near the
// button it opens from, in CSS pixels.
const FROM_EDGE = 8
const FROM_BUTTON = 4

function roleOf(item: SheetItem): string {
  if ('holds' in item) return 'menuitem'
  if (item.isChosen !== undefined) return 'menuitemradio'
  return item.isOn === undefined ? 'menuitem' : 'menuitemcheckbox'
}

// One line of a menu: its picture, its name, and at its end its key, or a tick
// where it is on.
function MenuLine(props: { item: SheetItem; onChoose: () => void }) {
  const { item } = props
  const choice = 'holds' in item ? undefined : item
  return (
    <>
      {choice?.isApart && <hr />}
      <button
        role={roleOf(item)}
        aria-checked={choice?.isChosen ?? choice?.isOn}
        aria-haspopup={choice ? undefined : 'menu'}
        aria-disabled={choice?.idle ? true : undefined}
        aria-description={choice?.idle}
        tabIndex={-1}
        // The keys go on from where the pointer is.
        onPointerEnter={({ currentTarget, pointerType }) => {
          if (pointerType === 'mouse')
            currentTarget.focus({ preventScroll: true })
        }}
        onClick={props.onChoose}
      >
        {item.picture !== undefined && <PictureOfItem picture={item.picture} />}
        <span>{item.label}</span>
        {choice?.isOn && <Icon name="check" />}
        {choice?.keys && <kbd aria-hidden>{choice.keys}</kbd>}
        {!choice && <Icon name="opensOn" />}
      </button>
    </>
  )
}

// Puts a menu that lies over everything with its corner at a point, or as near to
// it as has all of the menu on the screen.
function putAt(menu: HTMLElement, { x, y }: MenuPoint): void {
  const { width, height } = menu.getBoundingClientRect()
  const within = (at: number, size: number, whole: number) =>
    `${Math.max(FROM_EDGE, Math.min(at, whole - size - FROM_EDGE))}px`
  menu.style.left = within(x, width, window.innerWidth)
  menu.style.top = within(y, height, window.innerHeight)
}

// Puts one under its button, or over one in the lower half of the screen, which
// it leaves in sight. It goes from the button toward the middle of the window or
// the popover that the button is on.
function putByButton(menu: HTMLElement, button: HTMLElement): void {
  const { left, right, top, bottom } = button.getBoundingClientRect()
  const isOver = top + bottom > window.innerHeight
  const room = isOver ? top : window.innerHeight - bottom
  menu.style.maxHeight = `${room - FROM_BUTTON - FROM_EDGE}px`
  const { width, height } = menu.getBoundingClientRect()
  const on = button.closest('.window, .popover')?.getBoundingClientRect()
  const isAtStart = on && left + right < on.left + on.right
  putAt(menu, {
    x: isAtStart ? left : right - width,
    y: isOver ? top - FROM_BUTTON - height : bottom + FROM_BUTTON,
  })
}

// The lines of an open menu. It takes the keyboard while it is open: the arrow
// keys go from item to item, and Escape, a choice, a press elsewhere, or Tab
// closes it. From a point, or from the button of a window, it lies over
// everything else, and goes when what it is for is scrolled from under it or the
// screen has another size.
function OpenMenu(props: {
  label: string
  items: MenuItem[]
  from: MenuPoint | HTMLElement | undefined
  box: RefObject<HTMLElement | null>
  // Left by a press or the keyboard going elsewhere, or closed from inside.
  onLeave: () => void
  onClose: () => void
}) {
  const { from, box, onLeave, onClose } = props
  const menu = useRef<HTMLDivElement>(null)
  // The items of the item that was chosen to be looked into.
  const [held, setHeld] = useState<MenuChoice[]>()
  const leave = useEffectEvent(onLeave)

  useLayoutEffect(() => {
    if (!from || !menu.current) return
    if (!menu.current.matches(':popover-open')) menu.current.showPopover()
    if (from instanceof HTMLElement) putByButton(menu.current, from)
    else putAt(menu.current, from)
  }, [from, held])

  useEffect(() => {
    // At the foot of the screen, all of the menu comes into sight and not
    // its first item alone.
    if (!from) menu.current?.scrollIntoView({ block: 'nearest' })
    const chosen = menu.current?.querySelector<HTMLElement>(
      '[role=menuitemradio][aria-checked=true]',
    )
    const first = menu.current?.querySelector<HTMLElement>('[role^=menuitem]')
    ;(chosen ?? first)?.focus({ preventScroll: true })
  }, [from, held])

  useEffect(() => {
    if (!from) return
    const watching = new AbortController()
    document.addEventListener(
      'scroll',
      ({ target }) => {
        // A score that plays scrolls by itself, and no window goes with it.
        if (target instanceof Node && target.contains(box.current)) leave()
      },
      { capture: true, passive: true, signal: watching.signal },
    )
    window.addEventListener('resize', () => leave(), {
      signal: watching.signal,
    })
    return () => watching.abort()
  }, [from, box])

  useLeaving(box, true, onLeave, onClose)

  function choose(item: MenuItem) {
    if ('across' in item) return
    if ('holds' in item) return setHeld(item.holds)
    if (!item.staysOpen) onClose()
    if (!item.idle) item.run()
  }

  const lineOf = (item: SheetItem) => (
    <MenuLine key={item.label} item={item} onChoose={() => choose(item)} />
  )
  return (
    <div
      ref={menu}
      role="menu"
      aria-label={props.label}
      data-lies-over={from ? 'top' : 'opened'}
      popover={from ? 'manual' : undefined}
    >
      {(held ?? props.items).map((item) =>
        'across' in item ? (
          <div
            key={item.label}
            role="group"
            aria-label={item.label}
            className="menu-across"
          >
            {item.across.map(lineOf)}
          </div>
        ) : (
          lineOf(item)
        ),
      )}
      {held && (
        <MenuLine
          item={{ label: BACK, picture: 'back', run: () => undefined }}
          onChoose={() => setHeld(undefined)}
        />
      )}
    </div>
  )
}

// Whether some of its items stand side by side, where the arrows across go too.
function isAcross(items: MenuItem[]): boolean {
  return items.some((item) => 'across' in item)
}

// A button, of three dots unless it has other words, and the menu it opens
// under itself, or at a point where `ref` is told to, as a right click on what
// the menu is for does.
export function Menu(props: {
  label: string
  items: MenuItem[]
  // Whether it is a window's, which lies over the page: so does the menu then,
  // and the keyboard is left to the page.
  isOfWindow?: boolean
  // Its button's own look, where it isn't a quiet one on the thing.
  className?: string
  // The name of its button on the page.
  id?: string | undefined
  onOpen?: () => void
  ref?: Ref<MenuAtPoint>
  children?: ReactNode
}) {
  const { isOfWindow = false } = props
  const [open, setOpen] = useState<MenuPoint | HTMLElement | 'under'>()

  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  // What had the keyboard before it.
  const before = useRef<Element>(null)

  function openMenu(from: MenuPoint | HTMLElement | 'under') {
    before.current = document.activeElement
    setOpen(from)
    props.onOpen?.()
  }

  useImperativeHandle(props.ref, () => ({ openAt: openMenu }))

  const isFromButton = open === 'under' || open instanceof HTMLElement

  // Closing from inside the menu gives the keyboard back to its button, or to
  // the page.
  function close() {
    setOpen(undefined)
    const to = isOfWindow ? before.current : trigger.current
    if (to instanceof HTMLElement) to.focus({ preventScroll: true })
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Tab' && open) close()
    goThroughMenu(event, isAcross(props.items))
  }

  return (
    <div className="menu" ref={box} onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        id={props.id}
        className={props.className}
        aria-label={props.label}
        aria-haspopup="menu"
        aria-expanded={isFromButton}
        onPointerDown={isOfWindow ? keepFocus : undefined}
        onClick={({ currentTarget }) => {
          if (open) setOpen(undefined)
          else openMenu(isOfWindow ? currentTarget : 'under')
        }}
      >
        {props.children ?? <Icon name="more" />}
      </button>
      {open && (
        <OpenMenu
          label={props.label}
          items={props.items}
          from={open === 'under' ? undefined : open}
          box={box}
          onLeave={() => setOpen(undefined)}
          onClose={close}
        />
      )}
    </div>
  )
}

// What opens the menu of a thing at a right click on it: `menu` is the `ref`
// of its `Menu`, and `onContextMenu` is for all of the thing. Something inside
// it that has a menu of its own keeps the click.
export function useMenuAtPointer() {
  const menu = useRef<MenuAtPoint>(null)
  function onContextMenu(event: MouseEvent) {
    if (!asksForOwnMenu(event)) return
    event.preventDefault()
    event.stopPropagation()
    menu.current?.openAt({ x: event.clientX, y: event.clientY })
  }
  return { menu, onContextMenu }
}

// A menu with no button, open at a point for as long as it is there. The
// keyboard goes back to where it was once it closes.
export function MenuAt(props: {
  label: string
  items: MenuItem[]
  at: MenuPoint
  onClose: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const before = document.activeElement
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [])
  return (
    <div
      className="menu at-pointer"
      ref={box}
      onKeyDown={(event) => {
        if (event.key === 'Tab') props.onClose()
        goThroughMenu(event)
      }}
    >
      <OpenMenu
        label={props.label}
        items={props.items}
        from={props.at}
        box={box}
        onLeave={props.onClose}
        onClose={props.onClose}
      />
    </div>
  )
}
