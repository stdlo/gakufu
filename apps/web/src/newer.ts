// Another device's change to the open score, or the open song, shown in place
// of what is there. It is taken as if the score were closed and opened
// again: the editor lets go of the score, syncing puts the change in the
// library, and the editor reads it from there. While the person is in the
// middle of something the editor holds on to the score, and the change
// waits.

import { autosave, isUnsaved, type Saved } from './autosave.ts'
import { loadEntry } from './db.ts'
import type { Held } from './place.ts'
import { onAskedAside } from './stepAside.ts'
import type { StoredContent } from './stored.ts'

// How long after the last key or press the person is no longer in the
// middle of something, in milliseconds.
const QUIET = 1000

const TAKING = 'Taking a change from another device.'

// What tells of the person's hands: keys, and presses as they begin and end.
const TOUCHES = ['keydown', 'pointerdown', 'pointerup', 'pointercancel']

// What is open, as this needs it besides what saving it does.
export type Open<Work, Record extends StoredContent> = Saved<Work> & {
  // Whether the person is in the middle of something with it that has no key
  // or press of its own under way.
  isBusy: () => boolean
  // Keeps it from being changed, saying why, or with nothing lets it change
  // again.
  hold: (why: string | undefined) => void
  read: (id: string) => Promise<Record | undefined>
  // Shows what was read in the place of what is there.
  bringIn: (stored: Record) => void
}

// Whether the person is typing, or has what the browser did not store.
function isTypingOrUnsaved(): boolean {
  const isTyping = document.activeElement?.matches(
    'input:not([type=range]), textarea, select',
  )
  return isTyping === true || isUnsaved()
}

// Saves what is open as it changes, and has another device's change to it
// take its place, until the function it returns is called. That makes the
// last save, and resolves once it has settled.
export function keepInStep<Work, Record extends StoredContent>(
  id: string,
  held: Held,
  open: Open<Work, Record>,
): () => Promise<void> {
  let stopSaving = autosave(open)
  let taking: Promise<void> | undefined
  let isClosed = false
  let timer: number | undefined
  let isPressed = false
  let lastTouch = 0

  function touched({ type }: Event): void {
    if (type !== 'keydown') isPressed = type === 'pointerdown'
    lastTouch = Date.now()
  }

  // A drag is a press that has not ended.
  const isAtWork = () =>
    isPressed ||
    Date.now() - lastTouch < QUIET ||
    isTypingOrUnsaved() ||
    open.isBusy()

  // The score is held from before it is let go until it is read again: an
  // edit in between would be saved over the change.
  async function take(): Promise<void> {
    open.hold(TAKING)
    try {
      await stopSaving()
      const before = await loadEntry(id)
      await held.renew()
      const now = await open.read(id)
      if (isClosed) return
      if (now && now.written !== before.listed?.written) open.bringIn(now)
      stopSaving = autosave(open)
    } finally {
      open.hold(undefined)
    }
  }

  // Asks the place again once the person is no longer at work.
  function waitForQuiet(): void {
    timer = window.setTimeout(() => {
      if (isAtWork()) return waitForQuiet()
      timer = undefined
      void import('./place/syncing.ts').then(({ askAfterwards }) =>
        askAfterwards(),
      )
    }, QUIET)
  }

  onAskedAside((asked) => {
    if (asked !== id || taking || timer !== undefined) return
    if (isAtWork()) return waitForQuiet()
    taking = take()
      .catch(() => {
        // What is stored may no longer be what is shown, so nothing more
        // is saved over it.
        if (!isClosed) location.reload()
      })
      .finally(() => {
        taking = undefined
      })
  })
  for (const type of TOUCHES) window.addEventListener(type, touched, true)

  return () => {
    isClosed = true
    window.clearTimeout(timer)
    onAskedAside(undefined)
    for (const type of TOUCHES) window.removeEventListener(type, touched, true)
    return taking ?? stopSaving()
  }
}
