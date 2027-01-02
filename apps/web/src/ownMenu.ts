// A right click opens the menu of the thing under it, as in any application:
// a note's, a row's, a window's. The browser's own menu, which has Back,
// Reload, and Inspect, is left only where something is typed, since it is
// what copies and pastes there.

import { pressedBy } from './pointer.ts'

// What is typed in. A box to tick, a slider, and a button are pressed.
const TYPED_IN = `input:not([type=checkbox], [type=radio], [type=range],
  [type=button], [type=file]), textarea, [contenteditable]`

// Whether a press that asks for a menu asks for the thing's own: a mouse's,
// anywhere but in a field. A finger that rests asks for none.
export function asksForOwnMenu({
  target,
}: {
  target: EventTarget | null
}): boolean {
  const isTypedIn =
    target instanceof Element && target.closest(TYPED_IN) !== null
  return pressedBy() !== 'touch' && !isTypedIn
}

// Keeps the browser's menu away wherever the thing under the pointer has none
// of its own to open. It is called once.
export function keepOwnMenu(): void {
  document.addEventListener('contextmenu', (event) => {
    if (asksForOwnMenu(event)) event.preventDefault()
  })
}
