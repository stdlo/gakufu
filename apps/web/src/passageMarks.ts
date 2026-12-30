// Where the passage that repeats is on the drawn page.

import type { MeasureRef, Passage } from '@gakufu/core'
import type { Box, ScoreView } from '@gakufu/render'
import { here, type Editor } from './editor.ts'
import type { PassageEnd } from './passage.ts'

// The passage as it stands on one line of music, over every staff there. Its
// ends are on the lines that have them.
export type PassageLine = Box & { hasStart: boolean; hasEnd: boolean }

// How far before a note an end stands that is not at a barline, in CSS
// pixels.
const BEFORE_NOTE = 6

// How far across the page an end of a passage is, where its line is drawn.
export function endAcross(
  view: ScoreView,
  editor: Editor,
  { first, from, last, to }: Passage,
  end: PassageEnd,
): number | undefined {
  const { part, staff, voice } = here(editor) ?? { part: 0, staff: 0, voice: 0 }
  const measure = end === 'start' ? first : last
  const tick = end === 'start' ? from : to
  if (tick === 0 || tick === 'end') {
    const box = view.measureBox({ part, staff, measure }, true)
    return box && (tick === 0 ? box.left : box.left + box.width)
  }
  const box = view.cursorBox({ part, staff, measure, voice, tick }, true)
  return box && box.left - BEFORE_NOTE
}

function boxAround(boxes: Box[]): Box {
  const left = Math.min(...boxes.map((box) => box.left))
  const top = Math.min(...boxes.map((box) => box.top))
  const right = Math.max(...boxes.map((box) => box.left + box.width))
  const bottom = Math.max(...boxes.map((box) => box.top + box.height))
  return { left, top, width: right - left, height: bottom - top }
}

// The lines the passage stands on, of those that are drawn.
export function passageLines(view: ScoreView, editor: Editor): PassageLine[] {
  const { passage, score } = editor
  if (!passage) return []
  const staves = score.parts.flatMap(({ staves: own }, part) =>
    own.map((_, staff) => ({ part, staff })),
  )
  const lines: PassageLine[] = []
  for (let measure = passage.first; measure <= passage.last; measure += 1) {
    const boxes = staves
      .map((slot): MeasureRef => ({ ...slot, measure }))
      .map((ref) => view.measureBox(ref, true))
      .filter((box) => box !== undefined)
    if (boxes.length === 0) continue
    const box = boxAround(boxes)
    const line = lines.at(-1)
    const hasStart = measure === passage.first
    const hasEnd = measure === passage.last
    // Every measure of a line has its staves at one height.
    if (line?.top === box.top) {
      Object.assign(line, boxAround([line, box]), { hasEnd })
    } else {
      lines.push({ ...box, hasStart, hasEnd })
    }
  }
  return lines.map((line) => {
    const start = line.hasStart
      ? endAcross(view, editor, passage, 'start')
      : undefined
    const end = line.hasEnd
      ? endAcross(view, editor, passage, 'end')
      : undefined
    const left = start ?? line.left
    const right = end ?? line.left + line.width
    return { ...line, left, width: right - left }
  })
}
