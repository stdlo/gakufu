import { useMemo, useState } from 'react'
import { setEditing } from '../modes.ts'
import { PlusSheet } from '../PlusSheet.tsx'
import { useSettings } from '../settings.ts'
import { keepPageStill, takeFinger } from '../stillPage.ts'
import { getEditor, update, useEditor } from '../store.ts'
import type { Run } from '../Tool.tsx'
import { CircleMenu } from './CircleMenu.tsx'
import {
  choicesFor,
  KIND_SIGN,
  kindSelected,
  modeFor,
  type Choice,
  type CircleKind,
  type Held,
} from './circles.ts'
import { SignOf } from './SignOf.tsx'
import './circle.css'

const NAMED: Record<CircleKind, string> = {
  note: 'What to do with the note',
  rest: 'What to do with the rest',
  measure: 'What to do with the measure',
  word: 'What to do with the word',
  chordName: 'What to do with the chord name',
  finger: 'What to do with the finger',
}

// The round button at the thumb. It opens the circle for what is selected as a
// finger comes down on it, so that a slide from there is a slide from a note.
export function CircleButton(props: { onHold: (held: Held) => void }) {
  const { thumb } = useSettings()
  const selected = useEditor((editor) => kindSelected(editor)?.kind)
  if (!selected) return null
  function open(button: Element, by?: Held['by']) {
    const kind = kindSelected(getEditor())
    const { left, top, width, height } = button.getBoundingClientRect()
    const at = { x: left + width / 2, y: top + height / 2 }
    if (kind) {
      props.onHold({ ...kind, at, ...(by && { by }) })
    }
  }
  return (
    <button
      className="circle-button"
      data-thumb={thumb}
      aria-label="What to do"
      aria-haspopup="menu"
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return
        event.preventDefault()
        keepPageStill(event.target)
        takeFinger()
        open(event.currentTarget, {
          pointerId: event.pointerId,
          isPen: event.pointerType === 'pen',
        })
      }}
      // A key, and a screen reader, click with no press.
      onClick={({ detail, currentTarget }) => {
        if (detail === 0) open(currentTarget)
      }}
    >
      <SignOf sign={KIND_SIGN[selected]} />
    </button>
  )
}

// The circle while something is held, and the list that “More” opens.
export function CircleTools(props: {
  run: Run
  held: Held | undefined
  onHold: (held: Held | undefined) => void
}) {
  const { run, held, onHold } = props
  const [hasMore, setMore] = useState(false)
  const choices = useMemo(
    () => (held ? choicesFor(getEditor(), held) : []),
    [held],
  )
  function choose(choice: Choice) {
    if (!held) return
    onHold(undefined)
    update((editor) => ({
      ...setEditing(editor, true),
      mode: modeFor(held, editor),
    }))
    if (choice.command) run(choice.command)
    else setMore(true)
  }
  return (
    <>
      {hasMore && <PlusSheet run={run} onClose={() => setMore(false)} />}
      {held && (
        <CircleMenu
          held={held}
          label={NAMED[held.kind]}
          choices={choices}
          onChoose={choose}
          onClose={() => onHold(undefined)}
        />
      )}
    </>
  )
}
