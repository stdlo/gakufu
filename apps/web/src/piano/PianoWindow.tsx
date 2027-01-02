import { useEffect, useRef, type RefObject } from 'react'
import type { Desk, Side } from '../desk.ts'
import { isTyping } from '../modes.ts'
import { getEditor } from '../store.ts'
import type { Run } from '../Tool.tsx'
import type { Covered } from '../windowBox.ts'
import { Window } from '../Window.tsx'
import { EntryPiano } from './EntryPiano.tsx'
import { drop, dropAll, dropFrom, lift, liftKept } from './hand.ts'
import { PianoTools } from './PianoTools.tsx'
import { LETTERS, shiftTyped } from './typedKeys.ts'
import { useMidiKeys } from './useMidiKeys.ts'

// Lets go of the computer's keys and of what Shift keeps. A letter let go once
// the letters are commands again writes nothing. A key that comes up while the
// page has not the focus is not heard of, nor on a Mac one that comes up while
// the Command key is down.
function useLetsGo(): void {
  useEffect(() => {
    const onKeyUp = ({ key, code, timeStamp }: KeyboardEvent) => {
      if (key === 'Shift') liftKept()
      if (key === 'Meta') dropFrom(LETTERS)
      const press = { from: LETTERS, key: code }
      if (isTyping(getEditor())) lift(press, timeStamp)
      else drop(press)
    }
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', dropAll)
    return () => {
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', dropAll)
      dropAll()
    }
  }, [])
}

// The piano: its keys, and on its title what they are worked with. It docks at
// the bottom, where keys lie under what is read, or floats.
export function PianoWindow(props: {
  run: Run
  // Whether a finger writes notes with it, over the keyboard's bar.
  hasKeyboardUnder: boolean
  room: RefObject<HTMLElement | null>
  isMovable: boolean
  desk: Desk
  deskWith: (side: Side) => Desk
  onCovers: (covered: Covered) => void
  onClose: () => void
}) {
  const { run, hasKeyboardUnder, ...stands } = props
  const keys = useRef<HTMLDivElement>(null)
  const midi = useMidiKeys()
  useLetsGo()

  function goAnOctave(by: 1 | -1) {
    if (isTyping(getEditor())) {
      shiftTyped(by)
      return
    }
    const box = keys.current
    const white = box?.querySelector<HTMLElement>('.white')
    if (box && white) box.scrollLeft += by * 7 * white.offsetWidth
  }

  return (
    <Window
      {...stands}
      name="piano"
      title="Piano"
      about="piano"
      shows="piano"
      tools={
        <PianoTools
          run={run}
          hasKeyboardUnder={hasKeyboardUnder}
          onOctave={goAnOctave}
        />
      }
      settings={[midi]}
    >
      <EntryPiano box={keys} />
    </Window>
  )
}
