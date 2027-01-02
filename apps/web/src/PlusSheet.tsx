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
import { asTool, commandById, isOffered, whereOf } from './lookup.ts'
import { commandsIn, type MenuName } from './menus.ts'
import { PictureOpener } from './PictureMenu.tsx'
import { windowFor } from './ScoreBar.tsx'
import { getEditor } from './store.ts'
import { Tool, type Run } from './Tool.tsx'
import { TransposeOpener } from './Transpose.tsx'
import { useWindowSize } from './useWindowSize.ts'

// How far down, in CSS pixels, a finger draws the sheet before letting go puts
// it away.
const AWAY_AFTER = 64

// What the circle, or the keyboard, has no room for, in a sheet over it: a few
// things to add to what is selected, to change it, and to do with the whole score,
// and the search of every command for the rest. Over the keyboard it has Repeat
// too. The table of commands says what is in it. It has only what the mode offers
// and what it stands over has not, over a circle the keyboard's tabs first. It closes
// at a choice, at Close, at a press beside it, and drawn down by a finger.
export function PlusSheet(props: {
  run: Run
  // The commands that the circle which opened it offers itself. The keyboard
  // gives none, and stands in the place of the bar that has Repeat.
  besides?: string[]
  // Closed by a choice, which it then says, or without one.
  onClose: (chosen?: Command) => void
}) {
  const { onClose, besides } = props
  const box = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  // Where a finger came down that may draw the sheet down.
  const drawn = useRef<{ pointerId: number; y: number }>(undefined)
  // It has the keyboard while it is open, and gives it back unless something
  // that was chosen on it took it.
  useLayoutEffect(() => {
    const sheet = box.current
    const before = document.activeElement
    sheet?.focus({ preventScroll: true })
    return () => {
      const isIn = sheet?.contains(document.activeElement)
      if (isIn && before instanceof HTMLElement) {
        before.focus({ preventScroll: true })
      }
    }
  }, [])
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
  // It is no higher than the room over the foot of the screen, whichever way the
  // screen is held. Where all of it is in sight there is nothing to scroll, and
  // a finger anywhere on it draws it down. Where it scrolls, one on its heading
  // does.
  useWindowSize()
  useLayoutEffect(() => {
    const sheet = box.current
    const foot = sheet?.offsetParent
    if (!sheet || !foot || !body.current) return
    sheet.style.setProperty(
      '--sheet-room',
      `${foot.getBoundingClientRect().bottom}px`,
    )
    const { scrollHeight, clientHeight } = body.current
    sheet.toggleAttribute('data-fits', scrollHeight <= clientHeight)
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
        !besides?.includes(command.id ?? '') &&
        !command.keyboard?.some((mode) => mode === where.mode) &&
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
      data-lies-over="opened"
      role="dialog"
      aria-label="More"
      tabIndex={-1}
      ref={box}
      onPointerDown={(event) => {
        const { target } = event
        const isScrolled =
          body.current !== null &&
          body.current.scrollTop > 0 &&
          target instanceof Node &&
          body.current.contains(target)
        if (!event.isPrimary || isScrolled) return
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
      <div className="plus-body" ref={body}>
        {!besides && <Tool id="repeat" run={run} icon="repeat" text="Repeat" />}
        <section>
          <h2>Add</h2>
          <div>
            {besides && (
              <>
                {tools(putOn.filter(({ kind }) => kind === 'modes'))}
                {menu('marks')}
              </>
            )}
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
            {(['piano', 'panel'] as const)
              .filter((id) => id !== windowFor(where.instrument).id)
              .map((id) => (
                <ListedTool key={id} command={commandById(id)} run={run} />
              ))}
          </div>
        </section>
        <Tool id="find" run={run} icon="search" text="Search" />
      </div>
    </div>
  )
}
