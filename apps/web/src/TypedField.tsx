import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTakenBefore } from './takenBefore.ts'

// What is typed in, dragged, or opened where it is pressed.
const TAKES_THE_PRESS =
  'input:not([type=checkbox], [type=radio]), select, textarea'

// A field with no button to press after it. What was typed is taken at Enter, as
// the field is left, and before anything else is done: before a button acts, and
// before whatever `useTakenBefore` names. Where it can't be, the field is as it
// was, and nothing else is done by that press, so that why is still there to be
// read.
export function TypedField(props: {
  label: string
  value: string
  // What it asks for, or where it works.
  says?: string | undefined
  placeholder?: string
  inputMode?: 'numeric'
  // Whether it may run over several lines, where Enter begins another.
  isLong?: boolean | undefined
  // Takes what was typed and says whether it could. Where it couldn't, it has
  // said why.
  onTyped: (typed: string) => boolean
  // Says why nothing can be typed in it now, where that is so.
  refuse?: (() => void) | undefined
}) {
  const {
    label,
    value,
    isLong = false,
    onTyped,
    refuse,
    says,
    ...field
  } = props
  // What is typed and not taken yet.
  const [draft, setDraft] = useState<string>()
  const box = useRef<HTMLLabelElement>(null)

  // Whether nothing was typed, or what was could be taken.
  function take(): boolean {
    if (draft === undefined) return true
    setDraft(undefined)
    const typed = draft.trim()
    return typed === value || onTyped(typed)
  }

  // What was typed is on the page before what is done next reads it.
  const takeAtOnce = () => flushSync(take)
  useTakenBefore(takeAtOnce)
  const takeNow = useEffectEvent(takeAtOnce)
  const isTyped = useEffectEvent(() => draft !== undefined)
  useEffect(() => {
    // A press elsewhere leaves the field only as it is a click. Taken before, as
    // the button goes down, what is said of it could move the button away.
    const onPointerDown = (event: PointerEvent) => {
      const { target } = event
      const isInField =
        target instanceof Element && target.closest(TAKES_THE_PRESS) !== null
      if (isTyped() && !isInField) event.preventDefault()
    }
    const onClick = (event: MouseEvent) => {
      const { target } = event
      const isIn = target instanceof Node && box.current?.contains(target)
      if (isIn || takeNow()) return
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const listening = new AbortController()
    const first = { capture: true, signal: listening.signal }
    window.addEventListener('pointerdown', onPointerDown, first)
    window.addEventListener('click', onClick, first)
    return () => listening.abort()
  }, [])

  const its = {
    ...field,
    'aria-description': says,
    value: draft ?? value,
    autoComplete: 'off',
    readOnly: refuse !== undefined,
    onClick: refuse,
    onBlur: take,
  }
  return (
    <label className={isLong ? 'field long' : 'field'} ref={box}>
      <span>{label}</span>
      {isLong ? (
        <textarea
          {...its}
          rows={3}
          onChange={(event) => setDraft(event.target.value)}
        />
      ) : (
        <input
          {...its}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            if (refuse) refuse()
            else event.currentTarget.blur()
          }}
        />
      )}
    </label>
  )
}
