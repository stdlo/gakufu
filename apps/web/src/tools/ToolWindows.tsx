import { useCallback, useRef, type ComponentType, type RefObject } from 'react'
import { arrange } from '../desk.ts'
import { isPhoneSized } from '../screenSizes.ts'
import {
  coverWith,
  toggleToolWindow,
  useToolWindows,
  type ToolWindow,
} from '../toolWindows.ts'
import { useWindowSize } from '../useWindowSize.ts'
import type { Covered } from '../windowBox.ts'
import { Window } from '../Window.tsx'
import { TOOLS } from './address.ts'
import { InWindow } from './inWindow.ts'
import { Metronome } from './Metronome.tsx'
import { Tuner } from './Tuner.tsx'

const SHOWN: Record<ToolWindow, { title: string; Tool: ComponentType }> = {
  tuner: { title: 'Tuner', Tool: Tuner },
  metronome: { title: 'Metronome', Tool: Metronome },
}

// A press anywhere on a tool gives it the keyboard, where Space starts and stops
// it, and takes what was typed in a field of it first. A field that is pressed
// has it itself.
function takeKeyboard(event: React.PointerEvent<HTMLElement>): void {
  const { target, currentTarget } = event
  if (target instanceof Element && target.closest('input, select')) return
  event.preventDefault()
  currentTarget.focus({ preventScroll: true })
}

function OpenTool(props: {
  name: ToolWindow
  room: RefObject<HTMLElement | null>
}) {
  const { name, room } = props
  const { title, Tool } = SHOWN[name]
  const box = useRef<HTMLDivElement>(null)
  const onCovers = useCallback(
    (covered: Covered) => coverWith(name, covered),
    [name],
  )
  // It docks nowhere, so nothing on the desk is its.
  const desk = arrange({
    ...useWindowSize(),
    pages: false,
    issues: false,
    comparing: false,
    fingering: undefined,
    fingeringWidth: 0,
    piano: false,
  })
  return (
    <Window
      name={name}
      title={title}
      about="tools"
      room={room}
      isMovable
      desk={desk}
      deskWith={() => desk}
      shows={name}
      keyboardTo={box}
      settings={[
        {
          label: 'Over the whole screen',
          picture: 'expand',
          run: () => {
            toggleToolWindow(name)
            location.hash = `${TOOLS}/${name}`
          },
        },
      ]}
      onCovers={onCovers}
      onClose={() => toggleToolWindow(name)}
    >
      <InWindow value={box}>
        <div
          className="tools-screen"
          ref={box}
          tabIndex={-1}
          onPointerDown={takeKeyboard}
        >
          <Tool />
        </div>
      </InWindow>
    </Window>
  )
}

// The tools that are open as windows, over the score's place where a score is
// open and else over the page. The one opened last goes out of the way of the
// others. A browser's window that is made as small as a phone has room for none
// until it is larger.
export function ToolWindows() {
  const { open } = useToolWindows()
  const room = useRef<HTMLDivElement>(null)
  const { width, height } = useWindowSize()
  if (isPhoneSized(width, height)) return null
  return (
    <div className="tool-windows">
      <div className="window-room" ref={room} />
      {open.map((name) => (
        <OpenTool key={name} name={name} room={room} />
      ))}
    </div>
  )
}
