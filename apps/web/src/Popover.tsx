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

// The button that opens a popover, and closes it again. It looks pressed
// while the popover is open.
export function Opener(props: {
  popover: string
  className?: string
  // Its name, when it has no words on it.
  label?: string
  title?: string
  onPointerDown?: (event: React.PointerEvent) => void
  children: ReactNode
}) {
  const isOpen = useSyncExternalStore(
    subscribe,
    () =>
      document.getElementById(props.popover)?.matches(':popover-open') ?? false,
  )
  return (
    <button
      type="button"
      className={props.className}
      popoverTarget={props.popover}
      aria-expanded={isOpen}
      aria-label={props.label}
      title={props.title}
      onPointerDown={props.onPointerDown}
    >
      {props.children}
    </button>
  )
}

// The button a popover stands under: its own opener that is in sight, or
// else that of the popover it is opened from, which closes as this one
// opens.
function openerOf(box: HTMLElement): HTMLElement | null {
  const own = [
    ...document.querySelectorAll<HTMLElement>(
      `[popovertarget="${box.id}"]:not([popovertargetaction])`,
    ),
  ]
  const inSight = own.find((opener) => opener.checkVisibility())
  if (inSight) return inSight
  const from = document.getElementById(box.dataset.under ?? '')
  return from ? openerOf(from) : (own[0] ?? null)
}

// Puts a popover under its opener: from the opener's left edge, or up to
// its right edge when the opener is in the right half of the window. The
// stylesheet keeps it on the screen.
function placeUnderOpener(box: HTMLElement): void {
  const opener = openerOf(box)
  if (!opener) return
  const { left, right, bottom } = opener.getBoundingClientRect()
  const isOnRight = left + right > window.innerWidth
  // It does not hang out of the column its opener is in, as in the library.
  const column = opener.closest('header')?.getBoundingClientRect().left ?? 0
  box.style.setProperty(
    '--popover-left',
    isOnRight
      ? `max(${column}px, ${right}px - var(--popover-width))`
      : `${left}px`,
  )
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
// time, but for one that is held, which stays. The keyboard goes to its first control, and once it closes back to
// its opener, if that is what the keyboard was on, or to the page. It is
// closed by its Close button, which a phone needs, having no Escape key, by
// Escape, by its opener, or by a press outside it.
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
  // The popover it is also opened from, which closes as this one opens.
  // Where none of its own openers is in sight, it stands where that one
  // stood.
  standsUnder?: string
  // Why what was asked for from it was not done, always in sight.
  refusal?: ReactNode
  onOpen?: () => void
  onClose?: () => void
  children: ReactNode
}) {
  const { staysOpen = false, isHeld = false } = props
  const body = useRef<HTMLDivElement>(null)
  const focusBefore = useRef<Element>(null)
  // What is in it is made when it is first opened, and kept, so that what
  // was typed in it is there the next time.
  const [wasOpened, setWasOpened] = useState(false)

  function onBeforeToggle(event: React.ToggleEvent<HTMLDivElement>) {
    const box = event.currentTarget
    if (event.newState === 'open') {
      for (const other of document.querySelectorAll<HTMLElement>(
        '.popover:popover-open:not([data-held])',
      )) {
        other.hidePopover()
      }
      focusBefore.current = document.activeElement
      placeUnderOpener(box)
      // The browser gives the focus to what is marked for it as it opens the
      // popover, before the next key, so it has to be there by then.
      flushSync(() => setWasOpened(true))
      const isWithScore = staysOpen && focusBefore.current === document.body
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
    // Back to the button the keyboard opened it from: the one it stands
    // under, or another of its own.
    const before = focusBefore.current
    const opens =
      before === openerOf(box) ||
      before?.getAttribute('popovertarget') === box.id
    if (opens && before instanceof HTMLElement) before.focus()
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
