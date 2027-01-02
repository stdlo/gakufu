import { createContext, type RefObject } from 'react'

// The box of the window a tool is in, or nothing where it has the whole screen. In
// a window it has its keys only while the keyboard is in that, and is no page of
// its own.
export const InWindow = createContext<
  RefObject<HTMLElement | null> | undefined
>(undefined)
