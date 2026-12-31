// What Help opens at: the entry of what is on the screen as it is asked for.
// A popover, a panel, and a screen each name theirs with `data-help`.

import type { ModeName } from './editor.ts'
import type { Topic } from './helpTopics.ts'

// An entry of how things work, or the line of a mode.
export type HelpEntry = Topic | ModeName

// What was on the screen as the last press or key came down. A press on
// Help's button closes what is open before Help opens.
let atPress: string | undefined

// The entry of the popover that is open, or else of the innermost thing on
// the page that has one.
function entryOnScreen(): string | undefined {
  const popover = document.querySelector<HTMLElement>(
    '.popover[data-help]:popover-open',
  )
  if (popover) return popover.dataset.help
  const named = document.querySelectorAll<HTMLElement>(
    '[data-help]:not(.popover)',
  )
  const isInSight = (element: HTMLElement) =>
    element.checkVisibility({ visibilityProperty: true })
  return [...named].findLast(isInSight)?.dataset.help
}

// Called as every press and key comes down, before anything answers it.
export function noteScreen(): void {
  atPress = entryOnScreen()
}

export function askedEntry(): string | undefined {
  return atPress ?? entryOnScreen()
}
