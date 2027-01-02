import { useMemo, useRef, useState } from 'react'
import type { Command } from '../command.ts'
import type { Editor } from '../editor.ts'
import { commandById } from '../lookup.ts'
import { setEditing } from '../modes.ts'
import { PlusSheet } from '../PlusSheet.tsx'
import { useSettings } from '../settings.ts'
import { getEditor, update, useEditor } from '../store.ts'
import type { Run } from '../Tool.tsx'
import { CircleMenu } from './CircleMenu.tsx'
import {
  choicesFor,
  hasCircle,
  isOfThePage,
  modeFor,
  type Choice,
  type Held,
  type HeldKind,
} from './circles.ts'
import { take, takingOf } from './middle.ts'
import { PointerMenu } from './PointerMenu.tsx'
import type { Point } from './ring.ts'
import { Said, type Taken } from './Said.tsx'
import type { Placed } from './useFinger.ts'
import { goOnWriting } from './writing.ts'
import './circle.css'

const NAMED: Record<HeldKind, string> = {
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

function placedOf(choices: Choice[]): (Choice & Placed)[] {
  return choices.flatMap((choice) =>
    choice.way ? [{ ...choice, way: choice.way }] : [],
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
  // A choice that leaves the circle open changes what the next ones give.
  const editor = useEditor((now) => (held ? now : undefined))
  const choices = useMemo(
    () => (held && editor ? choicesFor(editor, held) : []),
    [held, editor],
  )

  // Goes on writing, unless a choice has gone on to another mode, as to type a
  // word. What was said of the choice stays.
  function goOn() {
    const was = writing.current
    writing.current = undefined
    const { mode, notice, offer } = getEditor()
    const isDone = ['normal', 'measures', 'notes'].includes(mode.name)
    if (!was || !isDone) return
    update((editor) => ({ ...goOnWriting(editor, was), notice, offer }))
  }

  function letGo() {
    writing.current = held?.writing
    onHold(undefined)
  }

  const isAtPointer = held?.place === 'pointer'
  const { rightClick } = useSettings()
  const isMenu =
    held !== undefined &&
    isAtPointer &&
    (rightClick === 'menu' || !hasCircle(held.kind))

  function choose({ command, takesAway }: Choice, stays: boolean) {
    if (!held) return
    if (!stays) letGo()
    // A choice for the page leaves the score as it is read.
    if (!isOfThePage(held.kind)) {
      update((now) => {
        const editing = setEditing(now, true)
        return { ...editing, mode: modeFor(held, editing) }
      })
    }
    if (!command && isAtPointer) {
      writing.current = undefined
      run(commandById('find'))
      return
    }
    if (!command) {
      setMore(
        placedOf(choices).flatMap(({ command: { id } = {} }) =>
          id ? [id] : [],
        ),
      )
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

  // What the middle takes has its circle where that of the note stood, so that
  // nothing moves under the finger.
  function takeInstead(middle: Point) {
    const now = getEditor()
    if (!held) return
    const { takes } = takingOf(now, held)
    update((current) => take(current, takes))
    onHold({
      ...takes,
      at: held.at,
      place: held.place,
      stands: middle,
      ...(held.writing && { writing: held.writing }),
    })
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
      {held && editor && !isMenu && (
        <CircleMenu
          held={held}
          isReading={editor.mode.name === 'view'}
          closesAtOnce={held.writing !== undefined}
          label={NAMED[held.kind]}
          choices={placedOf(choices)}
          chosen={takingOf(editor, held)}
          onChoose={choose}
          onTake={takeInstead}
          onClose={close}
        />
      )}
    </>
  )
}
