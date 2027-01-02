import { useEffect, useEffectEvent } from 'react'

// How long Undo stands where something was deleted. From then on it is put back
// from the trash.
const UNDO_FOR = 10_000

// Undo stays while the keyboard is on it, which would else be left nowhere, and
// while a sheet, a menu, or the trash is open, whose buttons would move from under a
// finger.
const HELD_BY =
  ':is(.library, .record) :is(.undo :focus-visible, [role=menu], :popover-open, .trash [open])'

// What was deleted just now, where it was, with the way to put it back. It goes
// by itself.
export function Undo(props: {
  what: string
  onUndo: () => void
  // It has stood for as long as it does.
  onOver: () => void
}) {
  const onOver = useEffectEvent(props.onOver)
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.querySelector(HELD_BY)) onOver()
    }, UNDO_FOR)
    return () => clearInterval(timer)
  }, [])
  return (
    <p className="row-note undo" role="status">
      Deleted {props.what}.
      <button autoFocus onClick={props.onUndo}>
        Undo
      </button>
    </p>
  )
}
