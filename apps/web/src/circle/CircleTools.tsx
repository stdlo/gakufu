import { useMemo, useRef, useState } from 'react'
import type { Command } from '../command.ts'
import type { Editor } from '../editor.ts'
import { commandById } from '../lookup.ts'
import { setEditing } from '../modes.ts'
import { PlusSheet } from '../PlusSheet.tsx'
import { usePlaying } from '../playback.ts'
import { keepPageStill, takeFinger } from '../stillPage.ts'
import { getEditor, update, useEditor } from '../store.ts'
import type { Run } from '../Tool.tsx'
import { CircleMenu } from './CircleMenu.tsx'
import {
  choicesFor,
  isOfThePage,
  KIND_SIGN,
  kindAtButton,
  modeFor,
  type Choice,
  type CircleKind,
  type Held,
} from './circles.ts'
import { useCircleAtPointer } from './hasCircle.ts'
import { PointerMenu } from './PointerMenu.tsx'
import { Said, type Taken } from './Said.tsx'
import { SignOf } from './SignOf.tsx'
import { usualPlace } from './usualPlace.ts'
import { goOnWriting } from './writing.ts'
import './circle.css'

const NAMED: Record<CircleKind, string> = {
  note: 'What to do with the note',
  rest: 'What to do with the rest',
  measure: 'What to do with the measure',
  word: 'What to do with the word',
  chordName: 'What to do with the chord name',
  finger: 'What to do with the finger',
  several: 'What to do with the notes',
  page: 'What to do with the page',
  playing: 'What to do while it plays',
}

// The commands a circle offers itself, on it or among the choices of a choice.
function commandsOn(choices: Choice[]): string[] {
  return choices
    .flatMap(({ command, ring = [] }) => [
      command,
      ...ring.map((one) => one.command),
    ])
    .flatMap((command) => (command?.id ? [command.id] : []))
}

// The round button at the thumb. It opens the circle for what is selected as a
// finger comes down on it, so that a slide from there is a slide from a note.
export function CircleButton(props: {
  isOpen: boolean
  onHold: (held: Held) => void
}) {
  // The score starts and ends playing by itself too.
  usePlaying()
  const selected = useEditor((editor) => kindAtButton(editor).kind)
  // The finger that opens it is on the button.
  function open(finger?: Required<Pick<Held, 'at' | 'by'>>) {
    const editor = getEditor()
    const kind = kindAtButton(editor)
    const writing = editor.mode.name === 'notes' && { writing: editor }
    const stands = usualPlace(kind.kind)
    props.onHold({
      ...kind,
      at: stands,
      place: 'usual',
      stands,
      ...finger,
      ...writing,
    })
  }
  return (
    <button
      className="circle-button"
      aria-label="What to do"
      aria-haspopup="menu"
      aria-expanded={props.isOpen}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return
        event.preventDefault()
        keepPageStill(event.target)
        takeFinger()
        const { clientX: x, clientY: y, pointerId } = event
        open({ at: { x, y }, by: { pointerId } })
      }}
      // A key, and a screen reader, click with no press.
      onClick={({ detail }) => {
        if (detail === 0) open()
      }}
    >
      <SignOf sign={KIND_SIGN[selected]} />
    </button>
  )
}

// The circle while something is held, or at the pointer of a right click the menu
// of the same choices, the list that “More” opens, and what is said once
// something was taken away. With a pointer “More” is the search of every command,
// and nothing is said over the music: the line under it has Undo's key.
export function CircleTools(props: {
  run: Run
  held: Held | undefined
  onHold: (held: Held | undefined) => void
}) {
  const { run, held, onHold } = props
  // What the circle that “More” was chosen on offers itself, while its list is
  // open, which then leaves that out.
  const [more, setMore] = useState<string[]>()
  const [taken, setTaken] = useState<Taken>()
  // The writing that goes on once what is held has been changed.
  const writing = useRef<Editor>(undefined)
  const choices = useMemo(
    () => (held ? choicesFor(getEditor(), held) : []),
    [held],
  )

  // Goes on writing, unless a choice has gone on to another mode, as to type a
  // word. What was said of the choice stays.
  function goOn() {
    const was = writing.current
    writing.current = undefined
    const { mode, notice, offer } = getEditor()
    if (!was || (mode.name !== 'normal' && mode.name !== 'notes')) return
    update((editor) => ({ ...goOnWriting(editor, was), notice, offer }))
  }

  function letGo() {
    writing.current = held?.writing
    onHold(undefined)
  }

  const isAtPointer = held?.place === 'pointer'
  const isMenu = !useCircleAtPointer() && isAtPointer

  function choose({ command, takesAway }: Choice, stays: boolean) {
    if (!held) return
    if (!stays) letGo()
    // A choice for the page leaves the score as it is read.
    if (!isOfThePage(held.kind)) {
      update((editor) => ({
        ...setEditing(editor, true),
        mode: modeFor(held, editor),
      }))
    }
    if (!command && isAtPointer) {
      writing.current = undefined
      run(commandById('find'))
      return
    }
    if (!command) {
      setMore(commandsOn(choices))
      return
    }
    const { score } = getEditor()
    run(command)
    goOn()
    // What the app has said of it itself is not said again.
    const { score: left, notice } = getEditor()
    if (takesAway && !isAtPointer && left !== score && !notice) {
      setTaken({ word: takesAway, at: held.stands ?? held.at, score: left })
    }
  }

  // A menu that “More” opened, and the search of every command, are for what
  // was held as well. Writing goes on once the menu is closed, and is left for
  // the search.
  function closeMore(chosen?: Command) {
    setMore(undefined)
    const menu = document.querySelector<HTMLElement>(
      '[popover=auto]:popover-open',
    )
    if (chosen?.id === 'find') writing.current = undefined
    else if (menu) {
      menu.addEventListener('toggle', function onToggle({ newState }) {
        if (newState !== 'closed') return
        menu.removeEventListener('toggle', onToggle)
        goOn()
      })
    } else goOn()
  }

  function close() {
    letGo()
    goOn()
  }

  return (
    <>
      {more && <PlusSheet run={run} besides={more} onClose={closeMore} />}
      {taken && (
        <Said taken={taken} run={run} onClose={() => setTaken(undefined)} />
      )}
      {held && isMenu && (
        <PointerMenu
          // Another thing clicked has its menu from its first line.
          key={`${held.at.x} ${held.at.y}`}
          held={held}
          label={NAMED[held.kind]}
          choices={choices}
          onChoose={(choice) => choose(choice, false)}
          onClose={close}
        />
      )}
      {held && !isMenu && (
        <CircleMenu
          held={held}
          label={NAMED[held.kind]}
          choices={choices}
          onChoose={choose}
          onClose={close}
        />
      )}
    </>
  )
}
