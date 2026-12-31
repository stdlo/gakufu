// Going back to a list or the library from what was opened from there.

import { isSharedLink } from '@gakufu/core'

// The library's address, which the app also opens at with none.
const LIBRARY = '#/'

// The page of the app that Back in the browser goes to, or nothing where that
// is no page of it or where the browser doesn't tell.
export function pageBefore(): string | undefined {
  if (!('navigation' in window)) return undefined
  const { currentEntry } = navigation
  const before = currentEntry && navigation.entries()[currentEntry.index - 1]
  if (!before?.url) return undefined
  const { pathname, hash } = new URL(before.url)
  return pathname === location.pathname ? hash || LIBRARY : undefined
}

// Goes to a page of the app that what is open was opened from, or stands under.
// The browser's own Back then goes on from there, and never to what was just
// left. A link holds its score in the address alone, so that is kept to go back
// to.
export function goBackTo(address: string): void {
  if (isSharedLink(location.hash)) location.hash = address
  else if (pageBefore() === address) history.back()
  else location.replace(address)
}

// The same for a press on a link, but one that opens it in another tab.
export function goBack(event: React.MouseEvent<HTMLAnchorElement>): void {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  goBackTo(event.currentTarget.hash)
}
