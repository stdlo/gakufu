// The rows of text and lines that run along a staff, over it and under it,
// and where each is put.

import type { Side } from '@gakufu/core'
import type { RenderContext } from 'vexflow/bravura'
import { isAcross, type Box } from './clearance.ts'
import { inkOf } from './ink.ts'
import { BOTTOM_LINE, SPACE } from './space.ts'

// A row along a staff on one system. All of it is on one line, which is
// counted in staff lines as VexFlow does: 0 is the staff's top line, and
// smaller is higher.
export type Row = {
  side: Side
  // How far out from the staff its line is at the least, and how far it keeps
  // from what is nearer the staff than itself, in spaces.
  least: number
  gap: number
  // Whether it is read along the whole line of music, and so has nothing else
  // level with it, however far along the line. Others may stand side by side.
  isAlone?: boolean
  draw: (ctx: RenderContext, line: number) => void
}

function movedDown(box: Box, by: number): Box {
  return { ...box, y: box.y + by }
}

// The line of a row, in spaces from the staff's nearest one: as near as it
// may be, and clear of the ink it is over or under. `own` is the row's ink
// with its line at 0.
function lineOf(
  { side, least, gap, isAlone }: Row,
  own: Box[],
  ink: Box[],
): number {
  const clear = gap * SPACE
  let y = side === 'above' ? -least * SPACE : (BOTTOM_LINE + least) * SPACE
  for (const box of own) {
    for (const met of ink) {
      if (!isAlone && !isAcross(box, met)) continue
      y =
        side === 'above'
          ? Math.min(y, met.y - clear - box.y - box.h)
          : Math.max(y, met.y + met.h + clear - box.y)
    }
  }
  return y / SPACE
}

// Puts rows outside the ink of a staff, whose top line is at 0, each clear of
// those before it on its side: they come in order from the nearest the staff
// to the farthest. Gives back the line of each, and the ink of the staff with
// its rows.
export function stackRows(
  rows: Row[],
  staffInk: Box[],
): { lines: number[]; ink: Box[] } {
  const ink = { above: [...staffInk], below: [...staffInk] }
  const lines = rows.map((row) => {
    const own = inkOf((ctx) => row.draw(ctx, 0))
    const line = lineOf(row, own, ink[row.side])
    ink[row.side].push(...own.map((box) => movedDown(box, line * SPACE)))
    return line
  })
  return { lines, ink: [...ink.above, ...ink.below] }
}
