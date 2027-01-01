import { useRef, type CSSProperties } from 'react'
import type { Score } from '@gakufu/core'
import { useLeaving } from '../leaving.ts'
import { useEditor } from '../store.ts'
import { Tool, type Run } from '../Tool.tsx'
import type { Point } from './ring.ts'

// What a choice has taken away, where the finger was, and the score it left.
export type Taken = { word: string; at: Point; score: Score }

// How far over what was held it is said, in CSS pixels, so that what became of
// that is in sight, or under it where there is no room over it.
const AWAY = 64

// Says that something was taken away, with Undo beside it, until the next press
// or change.
export function Said(props: { taken: Taken; run: Run; onClose: () => void }) {
  const { taken, run, onClose } = props
  const { word, at, score } = taken
  const box = useRef<HTMLDivElement>(null)
  const isSo = useEditor((editor) => editor.score === score)
  useLeaving(box, isSo, onClose, onClose)
  if (!isSo) return null
  const isRoomOver = at.y > 2 * AWAY
  const style: CSSProperties & Record<'--at', string> = {
    '--at': `${at.x}px`,
    top: isRoomOver ? at.y - AWAY : at.y + AWAY,
  }
  return (
    <div
      className="circle-said"
      data-lies-over="said"
      role="status"
      ref={box}
      style={style}
    >
      {word}
      <Tool id="undo" run={run} text="Undo" />
    </div>
  )
}
