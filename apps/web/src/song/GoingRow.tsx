import { durationText, durationTimes, type Song } from '@gakufu/song'
import { secondsToPlay } from '@gakufu/song/play'
import { useMemo } from 'react'
import { FASTEST, percentOf, SLOWEST, SPEED_STEP } from '../speeds.ts'
import { keepFocus } from '../keepFocus.ts'
import { usePointer } from '../pointer.ts'
import type { Going } from './going.ts'

// How much faster or slower a press has the song scroll.
const SCROLL_STEP = 1.1

type Steps = {
  value: string
  // None where it goes as slow or as fast as it can.
  slower: (() => void) | undefined
  faster: (() => void) | undefined
}

// What a song that goes by itself is held by, at the foot of the screen, and for
// a finger on a card over the bar: how fast it goes, and while the bars are away
// what stops it. A song that scrolls says how long all of it takes, and one that
// is played how fast that is beside its own tempo.
export function GoingRow(props: {
  going: Going
  song: Song
  isFull: boolean
  onStop: () => void
  onSpeed: (speed: number) => void
  onDuration: (duration: number) => void
}) {
  const isByTouch = usePointer() === 'touch'
  const { song, isFull, onSpeed, onDuration } = props
  const { does, isWaiting, speed } = props.going
  const isScrolling = does === 'scrolling'
  const ends = isScrolling ? 'Stop' : 'Pause'
  const duration = useMemo(() => secondsToPlay(song), [song])
  const steps: Steps = isScrolling
    ? {
        value: durationText(duration),
        slower: () => onDuration(durationTimes(duration, SCROLL_STEP)),
        faster: () => onDuration(durationTimes(duration, 1 / SCROLL_STEP)),
      }
    : {
        value: percentOf(speed),
        slower:
          speed > SLOWEST
            ? () => onSpeed(Math.max(SLOWEST, speed - SPEED_STEP))
            : undefined,
        faster:
          speed < FASTEST
            ? () => onSpeed(Math.min(FASTEST, speed + SPEED_STEP))
            : undefined,
      }
  return (
    <div
      className={isByTouch ? 'saying going' : 'bar going'}
      data-lies-over={isByTouch ? 'said' : undefined}
      role="toolbar"
      aria-label={isScrolling ? 'Scrolling' : 'Playing'}
      onPointerDown={keepFocus}
    >
      {isFull && (
        <button className="tool primary" onClick={props.onStop}>
          {isWaiting ? 'Loading' : ends}
        </button>
      )}
      <button className="tool" disabled={!steps.slower} onClick={steps.slower}>
        Slower
      </button>
      <output aria-label={isScrolling ? 'The whole song takes' : 'Speed'}>
        {steps.value}
      </output>
      <button className="tool" disabled={!steps.faster} onClick={steps.faster}>
        Faster
      </button>
    </div>
  )
}
