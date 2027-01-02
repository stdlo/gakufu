import { useEffect, useEffectEvent, useState, type RefObject } from 'react'
import { onWorkMoved, whereAtWork } from './atWork.ts'
import { isHandheld } from './pointer.ts'
import {
  atSide,
  canStepAside,
  clearPlace,
  coveredBy,
  isOnDesk,
  leavesLine,
  madeLower,
  nearerEnd,
  overlaps,
  type Box,
  type Covered,
  type Size,
} from './windowBox.ts'

export const NOTHING: Covered = { top: 0, bottom: 0 }

// Where a window stands that covers nothing it could not be scrolled out from
// under: where it was put, lower there if it has to be, or as it is where the
// other side has room for it.
function restingPlace(
  room: Size,
  pageHeight: number,
  home: Box,
  leastHeight: number,
  line: number,
): Box {
  if (leavesLine({ ...room, height: pageHeight }, home, line)) return home
  const lower = madeLower(room, home, line, nearerEnd(room, home))
  const isTooLow = lower.height < leastHeight
  return isTooLow && canStepAside(room, home) ? home : lower
}

// Where it goes from there for what is worked on, which it still lies over.
type Way = 'stays' | 'left' | 'right' | 'top' | 'foot'

function wayFrom(room: Size, resting: Box, worked: Box | undefined): Way {
  if (!worked || !overlaps(resting, worked)) return 'stays'
  const side =
    worked.left + worked.width / 2 < room.width / 2 ? 'right' : 'left'
  const isClear = !overlaps(atSide(room, resting, side), worked)
  if (canStepAside(room, resting) && isClear) return side
  return worked.top + worked.height / 2 < room.height / 2 ? 'foot' : 'top'
}

function goneTo(room: Size, resting: Box, line: number, way: Way): Box {
  if (way === 'stays') return resting
  return way === 'left' || way === 'right'
    ? atSide(room, resting, way)
    : madeLower(room, resting, line, way)
}

// Where a window that floats stands for what is worked on to be in sight, and
// what of the page it covers there. Where a line of music fits over it or under
// it the page is scrolled, so that the window lies over nothing worked on.
// Where none does it is made a little lower. Where that is not enough it goes to
// the other side for as long as what is worked on is where it was put, and where
// it is too wide for that it is made as low as it has to be. Other windows stand
// where they are and it goes clear of them, and then of what is worked on where
// that takes it over it, for as long as it would.
export function useClearOfWork(props: {
  room: RefObject<HTMLElement | null>
  // The room's size, and how high the page is that it lies over.
  size: Size | undefined
  pageHeight: number
  // Where the window was put, and how low it may be made there before it goes
  // to the other side instead.
  home: Box | undefined
  leastHeight: number
  // What it keeps clear of besides, which is other windows and what is open over
  // the page, and the least it is ever made for that.
  windows: Box[]
  over: Box[]
  least: Size
}): { stands: Box | undefined; covers: Covered } {
  const { room, size, pageHeight, home, leastHeight, least } = props
  const { windows, over } = props
  const [way, setWay] = useState<Way>('stays')
  const [line, setLine] = useState(0)
  // What was worked on when it last lay under the window for the others' sake.
  const [avoided, setAvoided] = useState<Box>()

  const restingWith = (line: number) =>
    home && size && restingPlace(size, pageHeight, home, leastHeight, line)
  const look = useEffectEvent(() => {
    const from = room.current?.getBoundingClientRect()
    if (!size || !from) return
    const { box, line } = whereAtWork()
    // A line higher than half the page is scrolled to as if there were none.
    const needed = Math.min(Math.ceil(line), pageHeight / 2)
    const resting = restingWith(needed)
    if (!resting) return
    const worked = box && {
      left: box.left - from.left,
      top: box.top - from.top,
      width: box.width,
      height: box.height,
    }
    const wayNow = wayFrom(size, resting, worked)
    setLine(needed)
    setWay(wayNow)
    const isOverWork = (clearOf: Box[]) => {
      const stands = goneTo(size, resting, needed, wayNow)
      const clear = clearPlace(size, stands, windows, clearOf, least)
      return worked !== undefined && overlaps(clear, worked)
    }
    const isAlone = windows.length === 0 && over.length === 0
    if (isAlone || !isOverWork(over)) setAvoided(undefined)
    else if (!avoided || isOverWork([...over, avoided])) setAvoided(worked)
  })
  useEffect(() => onWorkMoved(() => look()), [])
  // The page scrolls out from under the window first, which takes a frame.
  const { left, top, width, height } = home ?? {}
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => look())
    })
    return () => cancelAnimationFrame(frame)
  }, [left, top, width, height, size?.width, size?.height, windows, over])

  const isFull = isHandheld()
  const resting = restingWith(line)
  if (!home || !size || !resting || isOnDesk(size, home, isFull)) {
    const stands = home && size && clearPlace(size, home, windows, over, least)
    return { stands, covers: NOTHING }
  }
  const page = { ...size, height: pageHeight }
  const gone = goneTo(size, resting, line, way)
  const isLower = way === 'top' || way === 'foot'
  return {
    stands: clearPlace(
      size,
      gone,
      windows,
      avoided ? [...over, avoided] : over,
      least,
    ),
    covers: coveredBy(page, isLower ? gone : resting, line, isFull),
  }
}
