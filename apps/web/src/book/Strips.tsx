import type { BookPage, Part, Place } from '@gakufu/pages'
import { memo, useEffect, useRef, useSyncExternalStore } from 'react'
import { useScoreDress } from '../settings.ts'
import type { PagePictures } from './pagePictures.ts'

// What a press between two lines does: begins a piece there, or ends one.
export type Press = 'Cut' | 'End'

// A place on a page as it is written on the button that is at it, and read
// from there.
export function writtenPlace({ page, y }: Place): string {
  return `${page} ${y}`
}

export function placeOn(button: HTMLElement): Place {
  const [page = 0, y = 0] = (button.dataset.place ?? '').split(' ').map(Number)
  return { page, y }
}

type Shared = {
  // The pages' pictures, each of which is asked for as it comes near.
  pictures: PagePictures
  // Nothing while no place can be pressed.
  press: Press | undefined
  onPress: (place: Place) => void
}

// Some of a page, with a button at each place in it that can be pressed.
const Strip = memo(function Strip(
  props: Shared & {
    page: BookPage
    // Which page of the book it is, counted from 0, and from where to where.
    index: number
    top: number
    bottom: number
    // Whether its own top can be pressed too, since no piece begins there.
    isTopFree: boolean
  },
) {
  const { pictures, press, page, index, top, bottom } = props
  const { frame } = page
  const dress = useScoreDress()
  const url = useSyncExternalStore(pictures.subscribe, () =>
    pictures.urlOf(index),
  )
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = strip.current
    if (!element) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void pictures.ask(index, element.clientWidth)
      },
      { rootMargin: '100% 0px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [pictures, index])

  const high = bottom - top
  const share = (length: number) => `${(length / high) * 100}%`
  const places = page.cuts.filter(
    (y) => y < bottom && (y > top || (props.isTopFree && y === top)),
  )
  return (
    <div
      ref={strip}
      className="strip"
      style={{ aspectRatio: (frame.right - frame.left) / high }}
      {...dress}
    >
      {url && (
        <img
          src={url}
          alt=""
          decoding="async"
          data-as-it-was={page.asItWas || undefined}
          style={{ top: share(-top), height: share(page.height) }}
        />
      )}
      {press &&
        places.map((y) => {
          const place = { page: index, y }
          return (
            <button
              key={y}
              type="button"
              className={y === top ? 'cut at-top' : 'cut'}
              style={{ top: share(y - top) }}
              data-place={writtenPlace(place)}
              onClick={() => props.onPress(place)}
            >
              <span>{press}</span>
            </button>
          )
        })}
    </div>
  )
})

// The parts of the pages a piece has, or that are in none, under each other.
export function Strips(
  props: Shared & { parts: Part[]; pages: BookPage[]; isAPiece: boolean },
) {
  const { parts, pages, isAPiece, ...shared } = props
  return parts.map(({ page: index, top, bottom }, at) => {
    const page = pages[index]
    return (
      page && (
        <Strip
          key={index}
          page={page}
          index={index}
          top={top}
          bottom={bottom}
          isTopFree={!isAPiece || at > 0}
          {...shared}
        />
      )
    )
  })
}
