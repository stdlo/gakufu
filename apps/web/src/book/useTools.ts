import type { Ink } from '@gakufu/pages'
import { useEffect, useRef, useState } from 'react'

// How long after the last line the tools stay, in milliseconds.
const STAY = 6000

// The ink last written with, for the next score that is opened.
let lastInk: Ink = 'black'

// What the pencil does, and whether its tools are in sight. They come with the
// first line and go by themselves, and the pencil then writes, whatever it did
// before: what is not in sight is not to be remembered. While a finger or the
// mouse writes they stay, since that is a state to be ended.
export function useTools() {
  const [ink, setInk] = useState(lastInk)
  const [isErasing, setErasing] = useState(false)
  const [isByHand, setByHand] = useState(false)
  const [isOut, setOut] = useState(false)
  const timer = useRef(0)

  function putAway() {
    window.clearTimeout(timer.current)
    setOut(false)
    setErasing(false)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function takeOut() {
    window.clearTimeout(timer.current)
    if (!isByHand) timer.current = window.setTimeout(putAway, STAY)
    setOut(true)
  }

  return {
    ink,
    isErasing,
    isByHand,
    isOut: isOut || isByHand,
    putAway,
    takeOut,
    // While a line is being written they neither come nor go.
    hold: () => window.clearTimeout(timer.current),
    writeWith(chosen: Ink) {
      lastInk = chosen
      setInk(chosen)
      setErasing(false)
      takeOut()
    },
    erase() {
      setErasing(true)
      takeOut()
    },
    writeByHand(isOn: boolean) {
      setByHand(isOn)
      putAway()
    },
  }
}

export type Tools = ReturnType<typeof useTools>
