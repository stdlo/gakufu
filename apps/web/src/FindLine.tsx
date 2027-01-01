import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { isQuestion, typedName, type Choice, type Deed } from './choices.ts'
import type { Command } from './command.ts'
import { rowOf } from './FoundRows.tsx'
import { lineOffers, readLine } from './line.ts'
import { LineBox, type LineOffer, type LineRead } from './LineBox.tsx'
import type { Where } from './lookup.ts'
import { usePreviewOf } from './preview.ts'
import { WORKED_ON } from './ScoreSurface.tsx'
import { useEditor } from './store.ts'
import { tryOut } from './tryOut.ts'
import { noteUsed } from './used.ts'
import type { Covered } from './windowBox.ts'

// The words a line has once it is completed with a choice: one that asks has
// room after its name for the answer.
function completed(choice: Choice): string {
  return isQuestion(choice) ? `${choice.typed} ` : choice.typed
}

function Previewed({ choice }: { choice: Choice }) {
  usePreviewOf(choice)
  return null
}

// Whether what is worked on would be under a box this high at the foot, and
// would not be under one at the head.
function isLow(work: HTMLElement, height: number): boolean {
  const { top, bottom } = work.getBoundingClientRect()
  const boxes = [...work.querySelectorAll(`.overlay :is(${WORKED_ON})`)].map(
    (mark) => mark.getBoundingClientRect(),
  )
  return (
    boxes.some((box) => box.bottom > bottom - height) &&
    boxes.every((box) => box.top >= top + height)
  )
}

// The line that everything in the editor is found on and run from. The mode is
// not changed by what is done with it. It stands at the foot of the page, or at its head where
// it would be over what is worked on, so that the music need not move for it.
export function FindLine(props: {
  where: Where
  // The page's place, which what is docked under it takes from.
  room: RefObject<HTMLElement | null>
  // Hears how much of the page it lies over.
  onCovers: (covered: Covered | undefined) => void
  onRun: (command: Command, answer: string) => void
  onRefused: (why: string, offer: string | undefined) => void
  onClose: () => void
}) {
  const { where, room, onCovers } = props
  const box = useRef<HTMLDivElement>(null)
  const [isAtHead, setIsAtHead] = useState(false)
  useLayoutEffect(() => {
    const own = box.current
    if (!own?.parentElement || !room.current) return undefined
    const { height } = own.getBoundingClientRect()
    const isAtHead = isLow(own.parentElement, height)
    setIsAtHead(isAtHead)
    const below =
      own.parentElement.getBoundingClientRect().bottom -
      room.current.getBoundingClientRect().bottom
    onCovers(
      isAtHead
        ? { top: height, bottom: 0 }
        : { top: 0, bottom: Math.max(0, height - below) },
    )
    return () => onCovers(undefined)
  }, [room, onCovers])
  const editor = useEditor((editor) => editor)

  function run({ command, answer }: Deed) {
    noteUsed(typedName(command))
    props.onRun(command, answer)
  }

  function readOffer(choice: Choice): LineRead {
    if (isQuestion(choice)) return { says: choice.asks }
    const { says, isDone, offer } = tryOut(choice, editor)
    return { says, offer, run: isDone ? () => run(choice) : undefined }
  }

  function read(text: string) {
    const { says, offer, run: deed } = readLine(text, editor)
    const { offers, isWhole } = lineOffers(text, editor, where)
    return {
      says,
      offer,
      run: deed && (() => run(deed)),
      isWhole,
      offers: offers.map((choice): LineOffer => ({
        row: rowOf(choice, where, true),
        completed: completed(choice),
        read: () => readOffer(choice),
        look: <Previewed choice={choice} />,
      })),
    }
  }

  return (
    <div className={isAtHead ? 'over-page at-head' : 'over-page'} ref={box}>
      <LineBox
        read={read}
        onRefused={props.onRefused}
        onClose={props.onClose}
      />
    </div>
  )
}
