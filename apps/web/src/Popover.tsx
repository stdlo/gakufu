import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import { markPopoverOpen } from './popoverMark.ts'
import type { HelpEntry } from './helpEntries.ts'
import { Icon } from './icons.tsx'
import { isPhoneSized } from './screenSizes.ts'
import { focusScrollBox } from './ScrollBox.tsx'
import { useSystemBack } from './systemBack.ts'

// What the keyboard starts on in a popover: the control that is marked as its
// start, in its heading or under it, or else its first control, and of a
// setting's choices the one that is chosen. A field that waits is left until it
// is pressed.
const STARTS_AT = '[data-starts]'
const FIRST_CONTROL =
  'input:not([type=radio], [data-waits]), input:checked, select, textarea, button, a[href]'

// A popover says that it opened or closed to itself alone, so it is heard
// on the event's way down to it.
function subscribe(listener: () => void): () => void {
  document.addEventListener('toggle', listener, true)
  return () => document.removeEventListener('toggle', listener, true)
}

// The opener whose press is being answered, which the popover it opens
// reads as it opens.
let pressed: HTMLElement | undefined

// What each popover was last opened from: the button it stands under, and
// what the keyboard goes back to once it closes.
type Opening = { opener: HTMLElement | null; before?: HTMLElement }
const opened = new WeakMap<Element, Opening>()

// The popover of that name, while it is open.
function openPopover(id: string): HTMLElement | undefined {
  const box = document.getElementById(id)
  return box?.matches(':popover-open') ? box : undefined
}

// The button that opens a popover, and closes it again. It looks pressed
// while the popover is open from it, and not while another button opened it.
export function Opener(props: {
  popover: string
  className?: string
  // Its name, when it has no words on it.
  label?: string | undefined
  // What it says of itself besides its name: its key, or what is in it.
  says?: string | undefined
  // Whether nothing it opens works where the editor is. It still opens.
  dimmed?: boolean
  // Whether it can't be pressed for now.
  isOff?: boolean
  onPointerDown?: (event: React.PointerEvent) => void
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
      disabled={props.isOff}
      aria-description={props.says}
      onPointerDown={props.onPointerDown}
      onClick={(event) => {
        pressed = event.currentTarget
      }}
    >
      {props.children}
    </button>
  )
}

// Opens a popover from something that is no `Opener`, and which may be gone once it
// is open.
export function openFrom(id: string, from: HTMLElement): void {
  pressed = from
  document.getElementById(id)?.showPopover()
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
  return openerItStandsUnder(box) ?? own[0] ?? null
}

// The button of the popover or of the menu that has this one's place, where that
// is in sight.
function openerItStandsUnder(box: HTMLElement): HTMLElement | null {
  const from = document.getElementById(box.dataset.under ?? '')
  return from instanceof HTMLButtonElement ? from : from && openerInSight(from)
}

// What a popover is opened from, given the opener that was pressed, if one
// was, or else the button the keyboard is on, as a library row's is once its
// menu has closed. One pressed inside another popover, which has closed,
// stands for the button that one was opened from, but where this one has a place
// of its own. The keyboard goes back only to an opener that it was on.
function openingOf(box: HTMLElement, by: HTMLElement | undefined): Opening {
  const outer = by?.closest('.popover')
  const outers = outer && opened.get(outer)
  if (outers) {
    return { ...outers, opener: openerItStandsUnder(box) ?? outers.opener }
  }
  const focused = document.activeElement
  const opener =
    by ??
    openerInSight(box) ??
    (focused instanceof HTMLButtonElement ? focused : null)
  const goesBack =
    focused instanceof HTMLElement &&
    (focused === opener || focused.getAttribute('popovertarget') === box.id)
  return { opener, ...(goesBack && { before: focused }) }
}

// The least height that a popover is worth being cut to, to keep clear of what
// stands over the score and under it.
const LEAST_HEIGHT = 200

// The least width, with the room beside it, that one is worth being cut to.
const LEAST_WIDTH = 360
// What a window that floats keeps from the edge of the score's place, and how
// narrow it is made there for what opens beside it.
const WINDOW_GAP = 8
const NARROW_WINDOW = 360

type Place = { left: number; right: number; top: number; bottom: number }

// Where a popover can stand clear of what is docked beside the score and under
// it: the score's place, and the wider side there of a window that floats, as
// wide as it is once that window has gone to the edge and is narrow there.
// Outside the editor, and on a phone, which has no room to spare, it is the
// whole page.
function clearPlace(floating: Element | null): Place {
  const page = document.querySelector('.stage')
  const { innerWidth: right, innerHeight: bottom } = window
  if (
    !page?.checkVisibility({ visibilityProperty: true }) ||
    isPhoneSized(right, bottom)
  ) {
    return { left: 0, right, top: 0, bottom }
  }
  const stage = page.getBoundingClientRect()
  const box = floating?.getBoundingClientRect()
  if (!box) return stage
  const { left, top, width } = stage
  const before = box.left - left
  const after = stage.right - box.right
  const narrowed = Math.min(box.width, NARROW_WINDOW)
  const beside = Math.max(before, after, width - narrowed - WINDOW_GAP)
  if (beside < LEAST_WIDTH) return stage
  return before >= after
    ? { left, right: left + beside, top, bottom: stage.bottom }
    : {
        left: stage.right - beside,
        right: stage.right,
        top,
        bottom: stage.bottom,
      }
}

// Puts a popover under its opener, or over one that is in the lower half of
// the window: from the opener's left edge, or up to its right edge when the
// opener is in the right half. One opened from a window that floats stands
// beside that window. The stylesheet keeps it in the place that is clear.
function placeUnder(box: HTMLElement, opener: HTMLElement): void {
  const floating = document.querySelector('.window[data-at="float"]')
  const place = clearPlace(floating)
  const from = opener.getBoundingClientRect()
  const { left, right } = from
  const isOnRight = left + right > window.innerWidth
  const isBeside =
    floating?.contains(opener) === true &&
    (right <= place.left || left >= place.right)
  const { top, bottom } = isBeside
    ? { top: place.top, bottom: place.top }
    : from
  // It does not hang out of the column its opener is in, as in the library.
  const column = opener.closest('header')?.getBoundingClientRect().left ?? 0
  const { style } = box
  style.setProperty(
    '--popover-left',
    isOnRight
      ? `max(${column}px, ${right}px - var(--popover-width))`
      : `${left}px`,
  )
  box.toggleAttribute('data-over', top + bottom > window.innerHeight)
  style.setProperty('--opener-top', `${top}px`)
  style.setProperty('--opener-bottom', `${bottom}px`)
  style.setProperty('--free-left', `${place.left}px`)
  style.setProperty('--free-right', `${place.right}px`)
  const isLow = top - place.top < LEAST_HEIGHT
  style.setProperty('--free-top', isLow ? '0px' : `${place.top}px`)
  const isHigh = place.bottom - bottom >= LEAST_HEIGHT
  style.setProperty('--free-foot', isHigh ? `${place.bottom}px` : '100dvh')
}

// What a popover stands under. By touch the sheets that ••• opens have one place,
// under the one at the top right, whatever they are opened from: the hand that
// opens one in the middle of the music would have the music under it.
function standsUnder(
  box: HTMLElement,
  { opener }: Opening,
): HTMLElement | null {
  const isByTouch = document.documentElement.dataset.pointer === 'touch'
  if (!isByTouch || !box.matches('.more')) return opener
  const atTop = document.querySelector<HTMLElement>('.more-opener')
  return atTop?.checkVisibility() ? atTop : opener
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
      control.checkVisibility({ visibilityProperty: true }) &&
      !control.matches(
        ':disabled, [type=radio]:not(:checked), [tabindex="-1"]',
      ),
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
// keyboard was on, or to the page. It is closed by the cross at the end of its
// heading, which a phone needs, having no Escape key, by Escape, by its opener,
// or by a press outside it.
export function Popover(props: {
  id: string
  title: string
  // It holds long lines of text, or it is the sheet of what ••• stands on.
  isWide?: boolean
  isMore?: boolean
  // It is worked with alongside the score, so a press outside it leaves it
  // open, and opened with a pointer it leaves the keyboard to the score.
  staysOpen?: boolean
  // Work goes on in it, which opening another does not end.
  isHeld?: boolean
  // What is in it is made anew each time it opens, and nothing of it is there
  // while it is closed.
  isFresh?: boolean
  // The popover that has its opener where the page has no room for one, or the
  // button of the menu that does: a command then opens this one where that
  // one stands.
  standsUnder?: string
  // The entry of Help about it, which Help opens at while it is open.
  about?: HelpEntry
  // What stands in its heading, between its name and the cross.
  beside?: ReactNode
  // Goes back from a page one further in it, whose name it then has.
  onBack?: (() => void) | undefined
  // Why what was asked for from it was not done, always in sight.
  refusal?: ReactNode
  // Called as it is about to open, so that what it shows first is already
  // what it opens with: the browser says that it has opened a moment later.
  onOpening?: () => void
  onOpen?: () => void
  onClose?: () => void
  children: ReactNode
}) {
  const { staysOpen = false, isHeld = false, isFresh = false } = props
  const outer = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  // The score's place may change while it stays open, as when a window is
  // docked where it is.
  useEffect(() => {
    const box = outer.current
    const place = document.querySelector('.stage')
    if (!staysOpen || !box || !place) return
    const observer = new ResizeObserver(() => {
      const opener = opened.get(box)?.opener
      if (opener && box.matches(':popover-open')) placeUnder(box, opener)
    })
    observer.observe(place)
    return () => observer.disconnect()
  }, [staysOpen])
  // What is in it is made when it is first opened, and kept unless it is to
  // be fresh, so that what was typed in it is there the next time.
  const [isMade, setMade] = useState(false)
  // The browser closes one at the system's way back, but not one that stays.
  const [isStaying, setStaying] = useState(false)
  useSystemBack(isStaying, () => outer.current?.hidePopover())
  // The root says that a popover is open from as it opens until it closes,
  // or is taken off the page while open, which no event tells of.
  const unmark = useRef<() => void>(undefined)
  useEffect(() => () => unmark.current?.(), [])
  function markOpen(isOpen: boolean) {
    unmark.current?.()
    unmark.current = isOpen ? markPopoverOpen() : undefined
  }

  function onBeforeToggle(event: React.ToggleEvent<HTMLDivElement>) {
    // React hands on what opens and closes inside it as well.
    if (event.target !== event.currentTarget) return
    const box = event.currentTarget
    const by = pressed
    pressed = undefined
    markOpen(event.newState === 'open')
    if (event.newState === 'open') {
      for (const other of document.querySelectorAll<HTMLElement>(
        '.popover:popover-open:not([data-held])',
      )) {
        other.hidePopover()
      }
      const isWithScore = staysOpen && document.activeElement === document.body
      const opening = openingOf(box, by)
      opened.set(box, opening)
      const over = standsUnder(box, opening)
      if (over) placeUnder(box, over)
      props.onOpening?.()
      // The browser gives the focus to what is marked for it as it opens the
      // popover, before the next key, so it has to be there by then.
      flushSync(() => setMade(true))
      const first = isWithScore
        ? undefined
        : (box.querySelector(STARTS_AT) ??
          body.current?.querySelector(FIRST_CONTROL))
      box.querySelector('[autofocus]')?.removeAttribute('autofocus')
      first?.setAttribute('autofocus', '')
      return
    }
    const focused = document.activeElement
    if (!(focused instanceof HTMLElement) || !box.contains(focused)) return
    focused.blur()
    focusScrollBox()
    opened.get(box)?.before?.focus()
  }

  return (
    <div
      ref={outer}
      id={props.id}
      popover={staysOpen ? 'manual' : 'auto'}
      className={['popover', props.isWide && 'wide', props.isMore && 'more']
        .filter(Boolean)
        .join(' ')}
      role="dialog"
      aria-label={props.title}
      data-held={isHeld || undefined}
      data-under={props.standsUnder}
      data-help={props.about}
      data-lies-over="top"
      onKeyDown={staysOpen ? undefined : keepTabInside}
      onBeforeToggle={onBeforeToggle}
      onToggle={(event) => {
        // React hands on what folds and unfolds inside it as well.
        if (event.target !== event.currentTarget) return
        setStaying(staysOpen && event.newState === 'open')
        if (event.newState === 'open') {
          props.onOpen?.()
          return
        }
        if (isFresh) setMade(false)
        props.onClose?.()
      }}
    >
      <header className="popover-heading">
        {props.onBack && (
          <button
            type="button"
            className="goes-back"
            aria-label="Back"
            onClick={props.onBack}
          >
            <Icon name="back" />
          </button>
        )}
        <h2>{props.title}</h2>
        {props.beside}
        <button
          type="button"
          className="closes"
          aria-label="Close"
          popoverTarget={props.id}
          popoverTargetAction="hide"
        >
          <Icon name="close" />
        </button>
      </header>
      {props.refusal}
      <div className="popover-body" ref={body}>
        {isMade && props.children}
      </div>
    </div>
  )
}
