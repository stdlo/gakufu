// What is done where a window has no free place: the one that was opened longest
// ago gives way, and the screen that is open says so.

import { useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react'
import type { Box } from './windowBox.ts'

type OpenWindow = {
  box: HTMLElement
  title: string
  close: () => void
  isClosing: boolean
}

// In the order they were opened. One that is moved or resized by hand is then
// the last, so that it isn't taken from under the hand that put it there.
let open: OpenWindow[] = []

// The titles of those that gave way since the page was last drawn: one that
// closes may leave too little room still, and another goes at once.
let gone: string[] = []

const listeners = new Set<(titles: string) => void>()
const inWords = new Intl.ListFormat('en')

function giveWay({ title, close }: OpenWindow): void {
  if (gone.length === 0) requestAnimationFrame(() => (gone = []))
  gone = [...gone, title]
  close()
  for (const listener of listeners) listener(inWords.format(gone))
}

// Has the screen say which windows gave way.
export function useSaysGaveWay(say: (notice: string) => void): void {
  const tell = useEffectEvent(say)
  useLayoutEffect(() => {
    const listener = (titles: string) => tell(`${titles} closed to make room.`)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])
}

// The windows before one on the page, which are all that it keeps clear of or has
// its room cut by.
export function windowsBefore(box: HTMLElement): HTMLElement[] {
  const windows = [...document.querySelectorAll<HTMLElement>('.window')]
  return windows.slice(0, windows.indexOf(box))
}

export function useGivingWay(props: {
  box: RefObject<HTMLElement | null>
  title: string
  // The windows that leave this one no place, when they do. They are others each
  // time they are measured anew.
  crowdedBy: Box[] | undefined
  // Whether it is being moved or resized by hand.
  isHandled: boolean
  onClose: () => void
}): void {
  const { box, title, crowdedBy, isHandled } = props
  const close = useEffectEvent(props.onClose)
  const self = useRef<OpenWindow>(undefined)

  useLayoutEffect(() => {
    if (!box.current) return
    const opened: OpenWindow = {
      box: box.current,
      title,
      close: () => close(),
      isClosing: false,
    }
    self.current = opened
    open = [...open, opened]
    return () => {
      open = open.filter((one) => one !== opened)
    }
  }, [box, title])

  useLayoutEffect(() => {
    const handled = self.current
    if (!isHandled || !handled) return
    open = [...open.filter((one) => one !== handled), handled]
  }, [isHandled])

  // Before the page is drawn, so that no window is seen over another.
  useLayoutEffect(() => {
    const crowded = box.current
    if (!crowdedBy || !crowded) return
    const among = [...windowsBefore(crowded), crowded]
    const oldest = open.find((one) => among.includes(one.box))
    // Two that are crowded at once ask the same one, which closes once.
    if (!oldest || oldest.isClosing) return
    oldest.isClosing = true
    giveWay(oldest)
  }, [box, crowdedBy])
}
