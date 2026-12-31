// What a window tells what is drawn in it.

import { createContext } from 'react'

export type Fits = {
  // Whether a drawing fills the height that it is given. Else it is as high as
  // its width makes it.
  isFilled: boolean
  // Whether the window is being resized now: a drawing then grows and shrinks,
  // and shows neither more nor less.
  isResizing: boolean
}

export const WindowFits = createContext<Fits>({
  isFilled: false,
  isResizing: false,
})
