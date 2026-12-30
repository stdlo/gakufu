import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

// What the keyboard starts on in a popover: its first control, and of a
// setting's choices the one that is chosen.
const FIRST_CONTROL =
  'input:not([type=radio]), input:checked, select, textarea, button, a[href]'

// A popover says that it opened or closed to itself alone, so it is heard
// on the event's way down to it.
function subscribe(listener: () => void): () => void {
  document.addEventListener('toggle', listener, true)
  return () => document.removeEventListener('toggle', listener, true)
}

// The opener whose press is being answered, which the popover it opens
// reads as it opens.
type Pressed = { opener: HTMLElement; isOver: boolean }
let pressed: Pressed | undefined

// What each popover was last opened from: the button it stands under, and
// what the keyboard goes back to once it closes.
type Opening = { opener: HTMLElement | null; before?: HTMLElement }
const opened = new WeakMap<Element, Opening>()

// The popover of that name, while it is open.
function openPopover(id: string): HTMLElement | undefined {
  const box = document.getElementById(id)
  return box?.matches(':popover-open') ? box : undefined
}

// The popovers open over `box`, each opened from something inside it.
export function openOver(box: Element): Element[] {
  return [...document.querySelectorAll('.popover:popover-open')].filter(
    (popover) => box.contains(opened.get(popover)?.opener ?? null),
  )
}

// The button that opens a popover, and closes it again. It looks pressed
// while the popover is open from it, and not while another button opened it.
export function Opener(props: {
  popover: string
  className?: string
  // Its name, when it has no words on it.
  label?: string
  title?: string
  // Whether nothing it opens works where the editor is. It still opens.
  dimmed?: boolean
  onPointerDown?: (event: React.PointerEvent) => void
  // Whether what it opens stands over the popover it is in, which stays open
  // under it. Otherwise that one closes.
  isOver?: boolean
  // What a press that opens does besides.
  onOpening?: () => void
  children: ReactNode
}) {
  const button = useRef<HTMLButtonElement>(null)
  const isOpenFromHere = useSyncExternalStore(subscribe, () => {
    const box = openPopover(props.popover)
    return box !== undefined && opened.get(box)?.opener === button.current
  })
  return (
    <button
      ref={button}
      type="button"
      className={props.className}
      popoverTarget={props.popover}
      aria-expanded={isOpenFromHere}
      aria-label={props.label}
      aria-disabled={props.dimmed ? true : undefined}
      title={props.title}
      onPointerDown={props.onPointerDown}
      onClick={(event) => {
        pressed = {
          opener: event.currentTarget,
          isOver: props.isOver ?? false,
        }
        if (!openPopover(props.popover)) props.onOpening?.()
      }}
    >
      {props.children}
    </button>
  )
}

// The button for a popover that a command opened: its own opener that is in
// sight, or else that of the popover that has its opener.
function openerInSight(box: HTMLElement): HTMLElement | null {
  const own = [
    ...document.querySelectorAll<HTMLElement>(
      `[popovertarget="${box.id}"]:not([popovertargetaction])`,
    ),
  ]
  const inSight = own.find((opener) => opener.checkVisibility())
  if (inSight) return inSight
  const from = document.getElementById(box.dataset.under ?? '')
  return from ? openerInSight(from) : (own[0] ?? null)
}

// What a popover is opened from, given the opener that was pressed, if one
// was, or else the button the keyboard is on, as a library row's is once its
// menu has closed. One pressed inside another popover, which has closed,
// stands for the button that one was opened from. The keyboard goes back only
// to an opener that it was on, or to what it was on in what the popover opened
// over.
function openingOf(box: HTMLElement, by: Pressed | undefined): Opening {
  const outer = by?.isOver ? undefined : by?.opener.closest('.popover')
  const outers = outer && opened.get(outer)
  if (outers) return outers
  const focused = document.activeElement
  const opener =
    by?.opener ??
    openerInSight(box) ??
    (focused instanceof HTMLButtonElement ? focused : null)
  const goesBack =
    focused instanceof HTMLElement &&
    (focused === opener ||
      focused.getAttribute('popovertarget') === box.id ||
      by?.isOver === true)
  return { opener, ...(goesBack && { before: focused }) }
}

// Puts a popover under its opener, or over one that is in the lower half of
// the window: from the opener's left edge, or up to its right edge when the
// opener is in the right half. The stylesheet keeps it on the screen.
function placeUnder(box: HTMLElement, opener: HTMLElement): void {
  const { left, right, top, bottom } = opener.getBoundingClientRect()
  const isOnRight = left + right > window.innerWidth
  // It does not hang out of the column its opener is in, as in the library.
  const column = opener.closest('header')?.getBoundingClientRect().left ?? 0
  box.style.setProperty(
    '--popover-left',
    isOnRight
      ? `max(${column}px, ${right}px - var(--popover-width))`
      : `${left}px`,
  )
  box.toggleAttribute('data-over', top + bottom > window.innerHeight)
  box.style.setProperty('--opener-top', `${top}px`)
  box.style.setProperty('--opener-bottom', `${bottom}px`)
}

// Sends Tab from the last control of a popover round to its first, and with
// Shift from the first to the last, as in any dialog that covers the page.
function keepTabInside(event: React.KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'Tab') return
  const controls = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      'button, input, select, textarea, a[href], summary',
    ),
  ].filter(
    (control) =>
      control.checkVisibility() &&
      !control.matches(':disabled, [type=radio]:not(:checked)'),
  )
  const [from, to] = event.shiftKey
    ? [controls[0], controls.at(-1)]
    : [controls.at(-1), controls[0]]
  if (document.activeElement !== from) return
  event.preventDefault()
  to?.focus()
}

// What opens over the page from an `Opener` or a command. One is open at a
// time, but for one that is held, which stays. The keyboard goes to its
// first control, and once it closes back to its opener, if that is what the
// keyboard was on, or to the page. It is closed by its Close button, which a
// phone needs, having no Escape key, by Escape, by its opener, or by a press
// outside it.
export function Popover(props: {
  id: string
  title: string
  // It holds long lines of text.
  isWide?: boolean
  // It is worked with alongside the score, so a press outside it leaves it
  // open, and opened with a pointer it leaves the keyboard to the score.
  staysOpen?: boolean
  // Work goes on in it, which opening another does not end.
  isHeld?: boolean
  // The popover that has its opener where the page has no room for one: a
  // command then opens this one where that one stands.
  standsUnder?: string
  // The “?” that opens Help at what it leaves to Help, beside its heading.
  help?: ReactNode
  // Why what was asked for from it was not done, always in sight.
  refusal?: ReactNode
  onOpen?: () => void
  onClose?: () => void
  children: ReactNode
}) {
  const { staysOpen = false, isHeld = false } = props
  const body = useRef<HTMLDivElement>(null)
  // What is in it is made when it is first opened, and kept, so that what
  // was typed in it is there the next time.
  const [wasOpened, setWasOpened] = useState(false)

  function onBeforeToggle(event: React.ToggleEvent<HTMLDivElement>) {
    const box = event.currentTarget
    const by = pressed
    pressed = undefined
    if (event.newState === 'open') {
      const under = by?.isOver ? by.opener.closest('.popover') : null
      for (const other of document.querySelectorAll<HTMLElement>(
        '.popover:popover-open:not([data-held])',
      )) {
        if (other !== under) other.hidePopover()
      }
      const isWithScore = staysOpen && document.activeElement === document.body
      const opening = openingOf(box, by)
      opened.set(box, opening)
      if (opening.opener) placeUnder(box, opening.opener)
      // The browser gives the focus to what is marked for it as it opens the
      // popover, before the next key, so it has to be there by then.
      flushSync(() => setWasOpened(true))
      const first = isWithScore
        ? undefined
        : body.current?.querySelector(FIRST_CONTROL)
      body.current?.querySelector('[autofocus]')?.removeAttribute('autofocus')
      first?.setAttribute('autofocus', '')
      return
    }
    const focused = document.activeElement
    if (!(focused instanceof HTMLElement) || !box.contains(focused)) return
    focused.blur()
    opened.get(box)?.before?.focus()
  }

  return (
    <div
      id={props.id}
      popover={staysOpen ? 'manual' : 'auto'}
      className={props.isWide ? 'popover wide' : 'popover'}
      role="dialog"
      aria-label={props.title}
      data-held={isHeld || undefined}
      data-under={props.standsUnder}
      onKeyDown={staysOpen ? undefined : keepTabInside}
      onBeforeToggle={onBeforeToggle}
      onToggle={(event) => {
        if (event.newState === 'open') props.onOpen?.()
        else props.onClose?.()
      }}
    >
      <header className="popover-heading">
        <h2>{props.title}</h2>
        {props.help}
        <button
          type="button"
          popoverTarget={props.id}
          popoverTargetAction="hide"
        >
          Close
        </button>
      </header>
      {props.refusal}
      <div className="popover-body" ref={body}>
        {wasOpened && props.children}
      </div>
    </div>
  )
}
