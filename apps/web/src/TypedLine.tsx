import { useRef, useState } from 'react'
import type { Command } from './command.ts'
import { HelpAt } from './HelpAt.tsx'
import { useLeaving } from './leaving.ts'
import { readLine } from './line.ts'
import { useEditor } from './store.ts'

// One line at the foot of the page, opened with `:`. It says what Enter
// will do as the line is typed. Enter does it, or says why it does
// nothing, and Escape or a press elsewhere closes the line with nothing
// done. The mode is not changed by any of them.
export function TypedLine(props: {
  onRun: (command: Command, answer: string) => void
  onRefused: (why: string) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const box = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const { onClose } = props
  const line = readLine(
    text,
    useEditor((editor) => editor),
  )

  useLeaving(box, true, onClose, onClose)

  return (
    <form
      ref={box}
      className="typed-line"
      // The line has one place for the keyboard, which a press on its “?”
      // does not take from it.
      onMouseDown={(event) => {
        if (event.target !== input.current) event.preventDefault()
      }}
      onSubmit={(event) => {
        event.preventDefault()
        if (line.run) props.onRun(line.run.command, line.run.answer)
        else if (text.trim() !== '') props.onRefused(line.says)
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
      <output className={line.run ? 'does' : undefined}>
        {line.run ? `Enter: ${line.says}` : line.says}
      </output>
      {!line.run && <HelpAt topic="line" />}
    </form>
  )
}
