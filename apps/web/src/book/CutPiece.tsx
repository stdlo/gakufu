import {
  endedAt,
  joined,
  movedTo,
  partsBetween,
  placeFrom,
  type BookPage,
  type Piece,
  type Place,
} from '@gakufu/pages'
import { memo } from 'react'
import { Icon } from '../icons.tsx'
import type { PagePictures } from './pagePictures.ts'
import { Strips, writtenPlace } from './Strips.tsx'

// One of the two ends of a piece, each with a handle that moves it.
export type Held = { id: string; which: 'start' | 'end' }

export function handleOf({ id, which }: Held): string {
  return `[data-piece="${id}"] .piece-${which} .handle`
}

// The pieces once what is held is moved to a place.
export function movedHeld(
  pieces: Piece[],
  { id, which }: Held,
  place: Place,
  places: Place[],
): Piece[] {
  return which === 'start'
    ? movedTo(pieces, id, place, places)
    : endedAt(pieces, id, place, places)
}

// Changes the pieces, and has the keyboard stay on what `focus` selects.
export type ChangePieces = (
  made: (pieces: Piece[]) => Piece[],
  focus?: string,
) => void

type Handling = {
  isBusy: boolean
  // Every place the book can be cut at.
  places: Place[]
  onChange: ChangePieces
  // A pointer has hold of a handle.
  onHold: (held: Held, event: React.PointerEvent) => void
}

// Moves an end of a piece: dragged, or by the arrow keys from one place to the
// next.
function Handle(
  props: Handling & {
    held: Held
    at: Place
    // What it moves, as “the start of No. 2”.
    moves: string
  },
) {
  const { held, at, places } = props
  return (
    <button
      type="button"
      className="handle"
      aria-label={`Move ${props.moves}`}
      aria-description="Drag, or ↑ and ↓"
      disabled={props.isBusy}
      onPointerDown={(event) => props.onHold(held, event)}
      onKeyDown={(event) => {
        const by = { ArrowUp: -1, ArrowDown: 1 }[event.key]
        if (by === undefined) return
        event.preventDefault()
        const place = placeFrom(places, at, by)
        props.onChange(
          (pieces) => movedHeld(pieces, held, place, places),
          handleOf(held),
        )
      }}
    >
      <Icon name="grip" />
    </button>
  )
}

// One piece of a book: whether it is made a score, its name, its part of the
// pages under them, and where it ends before the next one begins, that end and
// what follows it in no piece. It is drawn anew only when something of its own
// changes, since a book may have hundreds.
export const CutPiece = memo(function CutPiece(
  props: Handling & {
    piece: Piece
    // Where the next one begins, or nothing for the last.
    next: Place | undefined
    name: string
    isFirst: boolean
    // What is done with it once it is ticked: “Keep” or “Read”.
    does: string
    // Whether the next press between two of its lines says where it ends, and
    // whether one anywhere cuts.
    isEnding: boolean
    canCut: boolean
    // Why it was not read, where it was to be.
    why: string | undefined
    pages: BookPage[]
    pictures: PagePictures
    onCut: (place: Place) => void
    onEnding: (id: string) => void
  },
) {
  const { piece, next, isBusy, isEnding, canCut, pages, pictures } = props
  const { places, onChange, onHold } = props
  const { id, start, end, isTicked, score } = piece
  const called = props.name || 'the piece'
  const handling = { isBusy, places, onChange, onHold }
  const set = (changes: Partial<Piece>) =>
    onChange((pieces) =>
      pieces.map((one) => (one.id === id ? { ...one, ...changes } : one)),
    )
  const endAt = (place: Place | undefined, focus: string) =>
    onChange((pieces) => endedAt(pieces, id, place, places), focus)
  return (
    <li data-piece={id}>
      <div className="piece-start">
        <div className="piece-head">
          <Handle
            {...handling}
            held={{ id, which: 'start' }}
            at={start}
            moves={`the start of ${called}`}
          />
          <label className="tick">
            <input
              type="checkbox"
              aria-label={`${props.does} ${called}`}
              checked={isTicked}
              disabled={isBusy}
              onChange={(event) => set({ isTicked: event.target.checked })}
            />
          </label>
          <input
            // A name that is counted anew is shown anew.
            key={props.name}
            aria-label="Number or name"
            defaultValue={props.name}
            maxLength={80}
            autoComplete="off"
            disabled={isBusy}
            onBlur={(event) => {
              const { value } = event.target
              if (value !== props.name) set({ typed: value })
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
          {!end && (
            <button
              type="button"
              aria-label={`End ${called}`}
              aria-pressed={isEnding}
              aria-description="End before the next piece"
              disabled={isBusy}
              onClick={() => props.onEnding(id)}
            >
              End
            </button>
          )}
          {!props.isFirst && (
            <button
              type="button"
              aria-label={`Join ${called} to the one before`}
              aria-description="Join to the piece before"
              disabled={isBusy}
              onClick={() =>
                onChange(
                  (pieces) => joined(pieces, id),
                  `[data-place="${writtenPlace(start)}"]`,
                )
              }
            >
              Join
            </button>
          )}
        </div>
        {props.why !== undefined && <p className="problem">{props.why}</p>}
        {props.does === 'Read' && score !== undefined && !isTicked && (
          // Leaving the page would end the reading of the others.
          <p>
            {isBusy ? (
              'Read'
            ) : (
              <a href={`#/score/${encodeURIComponent(score)}`}>
                Open the score
              </a>
            )}
          </p>
        )}
      </div>
      <div className={isTicked ? undefined : 'left'}>
        <Strips
          parts={partsBetween(start, end ?? next, pages)}
          isAPiece
          pages={pages}
          pictures={pictures}
          press={isEnding ? 'End' : canCut ? 'Cut' : undefined}
          onPress={
            isEnding
              ? (place) => endAt(place, handleOf({ id, which: 'end' }))
              : props.onCut
          }
        />
      </div>
      {end && (
        <>
          <div className="piece-end">
            <Handle
              {...handling}
              held={{ id, which: 'end' }}
              at={end}
              moves={`the end of ${called}`}
            />
            <span>End of {called}</span>
            <button
              type="button"
              aria-label={`Join what follows to ${called}`}
              aria-description="Join what follows to it"
              disabled={isBusy}
              onClick={() =>
                endAt(undefined, `[data-place="${writtenPlace(end)}"]`)
              }
            >
              Join
            </button>
          </div>
          <div className="left">
            <Strips
              parts={partsBetween(end, next, pages)}
              isAPiece={false}
              pages={pages}
              pictures={pictures}
              press={canCut ? 'Cut' : undefined}
              onPress={props.onCut}
            />
          </div>
        </>
      )}
    </li>
  )
})
