import { useEffect, type ReactNode } from 'react'

// What is under the row at the top of the library, of a list, and of a book to
// cut. Where a finger can reach the page it is a box of its own that the system
// scrolls, and the row over it stands still; elsewhere the page scrolls with
// all that is on it.
export function ScrollBox({ children }: { children: ReactNode }) {
  // Keys scroll only what has the focus, or what that is in.
  useEffect(() => {
    if (document.activeElement === document.body) focusScrollBox()
  }, [])
  return (
    <div className="scroll-box" tabIndex={-1}>
      <div className="column">{children}</div>
    </div>
  )
}

// Gives the keys to the box that scrolls, if one is on the screen.
export function focusScrollBox(): void {
  document
    .querySelector<HTMLElement>('.scroll-box')
    ?.focus({ preventScroll: true })
}
