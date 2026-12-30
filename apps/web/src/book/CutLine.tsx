import type { Cut, Place } from '@gakufu/pages'
import { useState } from 'react'
import { Icon } from '../icons.tsx'

// How far a cut is moved by one press of an arrow key, as a share of the
// page's height.
const STEP = 0.004

type Which = 'start' | 'end'

// Where a piece starts, with its name and what is done with it, and where it
// ends when that is said: each a line over the page it is on, moved by its
// handle.
export function CutLine(props: {
  title: string
  cut: Cut
  // The page this is on, and how high it is.
  page: number
  height: number
  placeUnder: (clientY: number) => Place | undefined
  // Whether the next press on a page says where it ends.
  isEnding: boolean
  onMoved: (moved: Partial<Record<Which, Place>>) => void
  onNamed: (title: string) => void
  onEnding: () => void
  onRemoved: () => void
}) {
  const { title, cut, page, height } = props
  // Where a line is while it is dragged. It is stored once it is let go.
  const [dragged, setDragged] = useState<{ which: Which; place: Place }>()

  function line(which: Which, label: string, more: React.ReactNode) {
    const stands = dragged?.which === which ? dragged.place : cut[which]
    if (stands?.page !== page) return undefined
    const move = (y: number) =>
      props.onMoved({
        [which]: { page, y: Math.max(0, Math.min(height, Math.round(y))) },
      })
    return (
      <div
        className={which === 'end' ? 'cut end' : 'cut'}
        role="group"
        aria-label={label}
        style={{ top: `${(stands.y / height) * 100}%` }}
      >
        <button
          className="handle"
          aria-label={`Move ${label}`}
          title="Drag, or ↑ and ↓"
          onKeyDown={(event) => {
            const by = { ArrowUp: -1, ArrowDown: 1 }[event.key]
            if (by === undefined) return
            event.preventDefault()
            move(stands.y + by * STEP * height)
          }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            setDragged({ which, place: stands })
          }}
          onPointerMove={(event) => {
            const place = dragged && props.placeUnder(event.clientY)
            // A line stays on its page: its handle would be lost with it.
            if (place?.page === page) setDragged({ which, place })
          }}
          onPointerUp={() => {
            if (dragged && dragged.place !== cut[which]) move(dragged.place.y)
            setDragged(undefined)
          }}
          onPointerCancel={() => setDragged(undefined)}
        >
          <Icon name="grip" />
        </button>
        {more}
      </div>
    )
  }

  return (
    <>
      {line(
        'start',
        title,
        <>
          <input
            key={title}
            aria-label={`Name of ${title}`}
            defaultValue={title}
            autoComplete="off"
            onBlur={(event) => {
              const typed = event.target.value.trim()
              if (typed !== title) props.onNamed(typed)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
          <button aria-pressed={props.isEnding} onClick={props.onEnding}>
            {cut.end ? 'No end' : 'End'}
          </button>
          <button onClick={props.onRemoved}>Remove</button>
        </>,
      )}
      {line('end', `End of ${title}`, <span>End of {title}</span>)}
    </>
  )
}
