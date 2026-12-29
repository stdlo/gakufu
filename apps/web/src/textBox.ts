// The lyric or chord box that is open, for a button or the command list to
// have it do what one of its keys does.

import type { BoxAction } from './command.ts'

let open: ((action: BoxAction) => void) | undefined

// Says which box is open, or that none is.
export function setOpenBox(does: ((action: BoxAction) => void) | undefined) {
  open = does
}

// Has the open box do something. False when no box is open.
export function askBox(action: BoxAction): boolean {
  open?.(action)
  return open !== undefined
}
