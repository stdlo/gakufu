import { useRef, useState } from 'react'
import { useLeaving } from './leaving.ts'

// What Enter would do with a line: the words that say it, and what does it. With
// nothing that does, the words say why.
export type LineRead = { says: string; run?: (() => void) | undefined }

// One line at the foot of the page, opened with `:`. It says what Enter
// will do as the line is typed. Enter does it, or says why it does
// nothing, and Escape or a press elsewhere closes the line with nothing
// done.
export function LineBox(props: {
  read: (text: string) => LineRead
  onRefused: (why: string) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const box = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const { onClose } = props
  const { says, run } = props.read(text)

  useLeaving(box, true, onClose, onClose)

  return (
    <form
      ref={box}
      className="typed-line"
      data-help="line"
      // The line has one place for the keyboard, which a press elsewhere on
      // it does not take from it.
      onMouseDown={(event) => {
        if (event.target !== input.current) event.preventDefault()
      }}
      onSubmit={(event) => {
        event.preventDefault()
        if (run) run()
        else if (text.trim() !== '') props.onRefused(says)
        onClose()
      }}
    >
      <label>
        <span aria-hidden="true">:</span>
        <input
          ref={input}
          autoFocus
          aria-label="Typed line"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          value={text}
          onChange={(event) => setText(event.target.value)}
          // Nor does Tab.
          onKeyDown={(event) => {
            if (event.key === 'Tab') event.preventDefault()
          }}
        />
      </label>
      <output className={run ? 'does' : undefined}>
        {run ? `Enter: ${says}` : says}
      </output>
    </form>
  )
}
