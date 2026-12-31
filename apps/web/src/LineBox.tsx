import { useId, useRef, useState, type ReactNode } from 'react'
import { FoundRows, listing, type Row } from './FoundRows.tsx'
import { useLeaving } from './leaving.ts'

// What Enter would do with a line: the words that say it, and what does it. With
// nothing that does, the words say why, with the command to offer beside them
// where there is one.
export type LineRead = {
  says: string
  run?: (() => void) | undefined
  offer?: string | undefined
}

// Something the words so far may mean, which stands under the line: as a row of
// a list, the words the line then has, what Enter would do with it, and what
// shows it on the page while it is chosen.
export type LineOffer = {
  row: Row
  completed: string
  read: () => LineRead
  look: ReactNode
}

// What a line comes to, and what is offered under it. Where the line itself
// says something in full that cannot be done, none of the offers is chosen.
type Reading = LineRead & { offers?: LineOffer[]; isWhole?: boolean }

// One line at the foot of the page, opened with `:`. It says what Enter
// will do as the line is typed, and what the words so far may mean stands
// under it: Tab completes the line with the one that is chosen, and the arrows
// choose. Enter does it, or says why it does nothing, and Escape or a press
// elsewhere closes the line with nothing done.
export function LineBox(props: {
  read: (text: string) => Reading
  onRefused: (why: string, offer: string | undefined) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  // How far the arrows have gone from what is chosen by itself.
  const [moved, setMoved] = useState<number>()
  const box = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useId()
  const { onClose } = props
  const reading = props.read(text)
  const { offers = [], isWhole = false } = reading
  const byItself = isWhole || text.trim() === '' ? -1 : 0
  const at = Math.min(moved ?? byItself, offers.length - 1)
  const chosen = offers[at]
  const { says, run } = chosen?.read() ?? reading

  useLeaving(box, true, onClose, onClose)

  function type(typed: string) {
    setText(typed)
    setMoved(undefined)
  }

  function enter(offer: LineOffer | undefined) {
    const { says, run, offer: instead } = offer?.read() ?? reading
    // What needs an answer has it typed after its name.
    if (!run && offer?.completed.endsWith(' ')) {
      type(offer.completed)
      return
    }
    if (run) run()
    else if (text.trim() !== '') props.onRefused(says, instead)
    onClose()
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const { key } = event
    if (key !== 'Tab' && key !== 'ArrowDown' && key !== 'ArrowUp') return
    // The line has one place for the keyboard, which Tab does not leave.
    event.preventDefault()
    if (key === 'ArrowDown') setMoved(Math.min(at + 1, offers.length - 1))
    else if (key === 'ArrowUp') setMoved(Math.max(at - 1, 0))
    else {
      const offer = chosen ?? (text.trim() ? offers[0] : undefined)
      if (offer) type(offer.completed)
    }
  }

  return (
    <form
      ref={box}
      className="typed-line"
      data-help="line"
      // Nor does a press elsewhere on it take the keyboard from it.
      onMouseDown={(event) => {
        if (event.target !== input.current) event.preventDefault()
      }}
      onSubmit={(event) => {
        event.preventDefault()
        enter(chosen)
      }}
    >
      <label>
        <span aria-hidden="true">:</span>
        <input
          {...(reading.offers && listing(list, at))}
          ref={input}
          autoFocus
          aria-label="Typed line"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          value={text}
          onChange={(event) => type(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </label>
      <output className={run ? 'does' : undefined}>
        {run ? `Enter: ${says}` : says}
      </output>
      {chosen?.look}
      {reading.offers && (
        <FoundRows
          id={list}
          name="What it may be"
          rows={offers.map(({ row }) => row)}
          chosen={at}
          onChoose={(index) => enter(offers[index])}
        />
      )}
    </form>
  )
}
