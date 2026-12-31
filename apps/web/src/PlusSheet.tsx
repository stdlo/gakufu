import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type PointerEvent,
} from 'react'
import { flushSync } from 'react-dom'
import { ListedTool } from './Bars.tsx'
import type { Command, TouchPlace } from './command.ts'
import { COMMANDS } from './commands.ts'
import { useLeaving } from './leaving.ts'
import { asTool, isOffered, whereOf } from './lookup.ts'
import { commandsIn, type MenuName } from './menus.ts'
import { PictureOpener } from './PictureMenu.tsx'
import { getEditor } from './store.ts'
import { Tool, type Run } from './Tool.tsx'
import { TransposeOpener } from './Transpose.tsx'

// How far down, in CSS pixels, a finger draws the sheet before letting go puts
// it away.
const AWAY_AFTER = 64

// What the kit, or the circle, has no room for, in a sheet over it: playing what
// is selected round and round, a few things to add to it, to change it, and to
// do with the whole score, and the search of every command for the rest. The
// table of commands says what is in it. It has only what the mode offers and
// neither the kit nor the circle has, the ways to other kits first. It closes
// at a choice, at Close, at a press beside it, and drawn down by a finger.
export function PlusSheet(props: {
  run: Run
  // The commands that what opened it offers itself.
  besides?: string[]
  // Closed by a choice, which it then says, or without one.
  onClose: (chosen?: Command) => void
}) {
  const { onClose, besides = [] } = props
  const box = useRef<HTMLDivElement>(null)
  // Where a finger came down that may draw the sheet down.
  const drawn = useRef<{ pointerId: number; y: number }>(undefined)
  const leave = () => onClose()
  useLeaving(box, true, leave, leave)
  // What one of its buttons opens over the page takes its place, before that
  // is in sight, so that the two are never open together.
  const leaveFor = useEffectEvent((event: Event) => {
    const { target } = event
    const opener =
      event instanceof ToggleEvent &&
      event.newState === 'open' &&
      target instanceof HTMLElement &&
      box.current?.querySelector(`[popovertarget="${CSS.escape(target.id)}"]`)
    if (opener) flushSync(() => onClose())
  })
  useEffect(() => {
    const opening = new AbortController()
    document.addEventListener('beforetoggle', leaveFor, {
      capture: true,
      signal: opening.signal,
    })
    return () => opening.abort()
  }, [])
  // Where all of it is in sight there is nothing to scroll, and a finger
  // anywhere on it draws it down. Where it scrolls, one on its heading does.
  useLayoutEffect(() => {
    const sheet = box.current
    if (sheet)
      sheet.toggleAttribute(
        'data-fits',
        sheet.scrollHeight <= sheet.clientHeight,
      )
  })
  const where = whereOf(getEditor())
  const run: Run = (command, answer) => {
    props.run(command, answer)
    onClose(command)
  }
  const toolsIn = (part: TouchPlace) =>
    COMMANDS.filter(
      (command) =>
        command.touch === part &&
        command.id !== where.mode &&
        !besides.includes(command.id ?? '') &&
        !command.kits?.some((mode) => mode === where.mode) &&
        isOffered(asTool(command), where),
    )
  const tools = (commands: Command[]) =>
    commands.map((command) => (
      <ListedTool key={command.title} command={command} run={run} />
    ))
  const menu = (name: MenuName) =>
    commandsIn(name, where).some((command) => isOffered(command, where)) && (
      <PictureOpener menu={name} />
    )
  const putOn = toolsIn('putOn')

  // The sheet goes down with a finger that draws it down from its top, and
  // away once it is let go far enough. One that scrolls what is in it is the
  // browser's.
  function follow(event: PointerEvent<HTMLDivElement>) {
    const from = drawn.current
    if (from?.pointerId !== event.pointerId) return
    const down = Math.max(0, event.clientY - from.y)
    event.currentTarget.style.translate = `0 ${down}px`
  }
  function letGo(event: PointerEvent<HTMLDivElement>) {
    const from = drawn.current
    if (from?.pointerId !== event.pointerId) return
    drawn.current = undefined
    event.currentTarget.style.translate = ''
    if (event.type === 'pointerup' && event.clientY - from.y > AWAY_AFTER) {
      onClose()
    }
  }

  return (
    <div
      className="plus-sheet"
      role="dialog"
      aria-label="More"
      ref={box}
      onPointerDown={(event) => {
        const isAtTop = event.currentTarget.scrollTop <= 0
        if (!event.isPrimary || !isAtTop) return
        drawn.current = { pointerId: event.pointerId, y: event.clientY }
      }}
      onPointerMove={follow}
      onPointerUp={letGo}
      onPointerCancel={letGo}
    >
      <header className="popover-heading">
        <h2>More</h2>
        <button type="button" onClick={leave}>
          Close
        </button>
      </header>
      <Tool id="repeat" run={run} icon="repeat" text="Repeat" />
      <section>
        <h2>Add</h2>
        <div>
          {tools(putOn.filter(({ kind }) => kind === 'modes'))}
          {menu('marks')}
          {where.mode !== 'measures' && menu('measure')}
          {tools(putOn.filter(({ kind }) => kind !== 'modes'))}
        </div>
      </section>
      <section>
        <h2>Change</h2>
        <div>{tools(toolsIn('around'))}</div>
      </section>
      <section>
        <h2>The whole score</h2>
        <div>
          <TransposeOpener />
          {tools(toolsIn('whole'))}
        </div>
      </section>
      <Tool id="palette" run={run} icon="search" text="Search" />
    </div>
  )
}
