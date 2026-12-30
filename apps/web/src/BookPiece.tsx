import type { DrawnPage } from '@gakufu/reader/draw'
import type { PartOfPage } from './bookPieces.ts'
import { Icon } from './icons.tsx'

// What came of reading a piece: the address of its score, or why there is
// none.
export type Outcome = { address: string } | { why: string }

// A place where the piece can be cut in two, before one of its lines.
function Gap(props: {
  line: number
  top: string
  // Between two pages, and not between two lines of one.
  isAtTop: boolean
  onCut: () => void
}) {
  return (
    <button
      type="button"
      className={props.isAtTop ? 'cut at-top' : 'cut'}
      style={{ top: props.top }}
      data-line={props.line}
      onClick={props.onCut}
    >
      <span>Cut</span>
    </button>
  )
}

// The part of a page a piece has, with a place to cut before each line but
// the piece's first.
function Strip(props: {
  part: PartOfPage
  page: DrawnPage
  url: string | undefined
  isFirst: boolean
  isBusy: boolean
  onCut: (line: number) => void
}) {
  const { part, page, onCut } = props
  const height = part.bottom - part.top
  const heightAt = (y: number) => `${((y - part.top) / height) * 100}%`
  const cuts = props.isFirst ? part.cuts : [part.top, ...part.cuts]
  const firstCut = props.isFirst ? part.line + 1 : part.line
  return (
    <div className="strip" style={{ aspectRatio: page.width / height }}>
      <img
        src={props.url}
        width={page.width}
        height={page.height}
        alt=""
        loading="lazy"
        decoding="async"
        style={{ top: heightAt(0) }}
      />
      {!props.isBusy &&
        cuts.map((cut, index) => {
          const line = firstCut + index
          return (
            <Gap
              key={line}
              line={line}
              top={heightAt(cut)}
              isAtTop={line === part.line}
              onCut={() => onCut(line)}
            />
          )
        })}
    </div>
  )
}

// One piece of a book: whether it is read, its name, and its part of the
// pages under them. All but the first have a handle to move the cut they begin
// at, and a button that joins them to the piece before.
export function BookPiece(props: {
  id: number
  name: string
  isTicked: boolean
  isFirst: boolean
  // Being read, or waiting to be: nothing of it can be changed.
  isBusy: boolean
  outcome: Outcome | undefined
  parts: PartOfPage[]
  pages: DrawnPage[]
  urls: string[]
  onTick: (isTicked: boolean) => void
  onName: (typed: string) => void
  onCut: (line: number) => void
  onJoin: () => void
  onHold: (event: React.PointerEvent) => void
  // Moves the cut it begins at by so many lines.
  onStep: (by: number) => void
}) {
  const { name, isBusy, outcome } = props
  const called = name || 'the piece'
  return (
    <li data-piece={props.id} className={props.isTicked ? undefined : 'left'}>
      <div className="piece-head">
        {!props.isFirst && (
          <button
            type="button"
            className="handle"
            aria-label={`Move the start of ${called}`}
            title="Drag, or ↑ and ↓"
            disabled={isBusy}
            onPointerDown={props.onHold}
            onKeyDown={(event) => {
              const by = { ArrowUp: -1, ArrowDown: 1 }[event.key]
              if (by === undefined) return
              event.preventDefault()
              props.onStep(by)
            }}
          >
            <Icon name="grip" />
          </button>
        )}
        <label className="tick">
          <input
            type="checkbox"
            aria-label={`Read ${called}`}
            checked={props.isTicked}
            disabled={isBusy}
            onChange={(event) => props.onTick(event.target.checked)}
          />
        </label>
        <input
          // A name that is counted anew is shown anew.
          key={name}
          aria-label="Number or name"
          defaultValue={name}
          maxLength={80}
          autoComplete="off"
          disabled={isBusy}
          onBlur={(event) => {
            if (event.target.value !== name) props.onName(event.target.value)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
        {!props.isFirst && (
          <button
            type="button"
            aria-label={`Join ${called} to the one before`}
            title="Join to the piece before"
            disabled={isBusy}
            onClick={props.onJoin}
          >
            Join
          </button>
        )}
      </div>
      {outcome &&
        ('why' in outcome ? (
          <p className="problem">{outcome.why}</p>
        ) : (
          // Leaving the page would end the reading of the others.
          <p>
            {isBusy ? 'Read' : <a href={outcome.address}>Open the score</a>}
          </p>
        ))}
      {props.parts.map((part, index) => {
        const page = props.pages[part.page]
        return (
          page && (
            <Strip
              key={part.page}
              part={part}
              page={page}
              url={props.urls[part.page]}
              isFirst={index === 0}
              isBusy={isBusy}
              onCut={props.onCut}
            />
          )
        )
      })}
    </li>
  )
}
