import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

// What is typed in, dragged, or opened where it is pressed.
const TAKES_THE_PRESS =
  'input:not([type=checkbox], [type=radio]), select, textarea'

// Ctrl+S, or with Command on a Mac, which saves a copy wherever the keys go.
function savesCopy({ key, ctrlKey, metaKey }: KeyboardEvent): boolean {
  return (ctrlKey || metaKey) && key.toLowerCase() === 's'
}

// A field with no button to press after it. What was typed is taken at Enter, as
// the field is left, and before anything else is done: before a button acts or a
// copy is saved, before another screen comes, and before the page goes. Where it
// can't be, the field is as it was, and nothing else is done by that press, so
// that why is still there to be read.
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
  const takeNow = useEffectEvent(() => flushSync(take))
  const isTyped = useEffectEvent(() => draft !== undefined)
  useEffect(() => {
    const takeBefore = (event: Event) => {
      if (takeNow()) return
      event.preventDefault()
      event.stopImmediatePropagation()
    }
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
      if (!isIn) takeBefore(event)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (savesCopy(event)) takeBefore(event)
    }
    const listening = new AbortController()
    const { signal } = listening
    const first = { capture: true, signal }
    window.addEventListener('pointerdown', onPointerDown, first)
    window.addEventListener('click', onClick, first)
    window.addEventListener('keydown', onKeyDown, first)
    // A new address is told of by `popstate` first, before the `hashchange` that
    // has another screen come. After `pagehide` the page says that it is hidden,
    // at which it is saved once more.
    window.addEventListener('popstate', takeNow, { signal })
    window.addEventListener('pagehide', takeNow, { signal })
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
    <label className="field" ref={box}>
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
