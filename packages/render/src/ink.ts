// Where the ink of a drawing is, found by drawing it on a page that keeps
// nothing but boxes. What is drawn is what is measured, so whatever is added
// to a drawing is in what keeps clear of it.

import { Element, RenderContext, type FontInfo } from 'vexflow/bravura'
import type { Box } from './clearance.ts'

type Point = { x: number; y: number }

// A slanted line and a curve are kept in pieces about this wide, so that
// their boxes follow them.
const PIECE = 10
// How many pieces a curve and a circle are kept in.
const CURVE_PIECES = 8

function boxOf(points: Point[]): Box {
  const xs = points.map(({ x }) => x)
  const ys = points.map(({ y }) => y)
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

function wider({ x, y, w, h }: Box, by: number): Box {
  return { x: x - by, y: y - by, w: w + 2 * by, h: h + 2 * by }
}

// The point this far along a line or a curve, given the points that shape
// it: its two ends, with what bends it between them.
function pointAlong(shape: Point[], share: number): Point {
  const [first, ...rest] = shape
  if (!first) return { x: 0, y: 0 }
  if (rest.length === 0) return first
  const from = pointAlong(shape.slice(0, -1), share)
  const to = pointAlong(rest, share)
  return {
    x: from.x + (to.x - from.x) * share,
    y: from.y + (to.y - from.y) * share,
  }
}

class InkContext extends RenderContext {
  readonly boxes: Box[] = []
  fillStyle = ''
  strokeStyle = ''
  // The boxes of the path being drawn, and where its pen is.
  private path: Box[] = []
  private pen: Point = { x: 0, y: 0 }
  private lineWidth = 1
  private readonly text = new Element()
  private readonly saved: { lineWidth: number; font: FontInfo }[] = []
  private turn: (Point & { angle: number }) | undefined

  private keep(box: Box): void {
    const { turn } = this
    if (!turn) {
      this.boxes.push(box)
      return
    }
    const [cos, sin] = [Math.cos(turn.angle), Math.sin(turn.angle)]
    const turned = ({ x, y }: Point) => ({
      x: turn.x + (x - turn.x) * cos - (y - turn.y) * sin,
      y: turn.y + (x - turn.x) * sin + (y - turn.y) * cos,
    })
    const pieces = Math.max(1, Math.ceil(box.w / PIECE))
    const w = box.w / pieces
    for (let index = 0; index < pieces; index += 1) {
      const x = box.x + index * w
      const corners = [x, x + w].flatMap((side) => [
        turned({ x: side, y: box.y }),
        turned({ x: side, y: box.y + box.h }),
      ])
      this.boxes.push(boxOf(corners))
    }
  }

  private drawAlong(shape: Point[], pieces: number): void {
    let from = this.pen
    for (let index = 1; index <= pieces; index += 1) {
      const to = pointAlong([this.pen, ...shape], index / pieces)
      this.path.push(boxOf([from, to]))
      from = to
    }
    this.pen = from
  }

  beginPath(): this {
    this.path = []
    return this
  }

  moveTo(x: number, y: number): this {
    this.pen = { x, y }
    return this
  }

  lineTo(x: number, y: number): this {
    const { pen } = this
    const isLevel = pen.x === x || pen.y === y
    const pieces = isLevel ? 1 : Math.ceil(Math.abs(x - pen.x) / PIECE)
    this.drawAlong([{ x, y }], pieces)
    return this
  }

  bezierCurveTo(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x: number,
    y: number,
  ): this {
    const shape = [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
      { x, y },
    ]
    this.drawAlong(shape, CURVE_PIECES)
    return this
  }

  quadraticCurveTo(x1: number, y1: number, x: number, y: number): this {
    const shape = [
      { x: x1, y: y1 },
      { x, y },
    ]
    this.drawAlong(shape, CURVE_PIECES)
    return this
  }

  // The whole circle, whatever part of it is drawn: every circle here is a
  // recorder's hole.
  arc(x: number, y: number, radius: number): this {
    this.path.push(wider({ x, y, w: 0, h: 0 }, radius))
    return this
  }

  closePath(): this {
    return this
  }

  fill(): this {
    for (const box of this.path) this.keep(box)
    return this
  }

  // A stroke is as wide as its line across it, and ends where the line does.
  stroke(): this {
    const by = this.lineWidth / 2
    for (const { x, y, w, h } of this.path) {
      const [across, down] = [h === 0 ? 0 : by, w === 0 ? 0 : by]
      this.keep({
        x: x - across,
        y: y - down,
        w: w + 2 * across,
        h: h + 2 * down,
      })
    }
    return this
  }

  // VexFlow draws a rectangle at once, with no call to stroke it.
  rect(x: number, y: number, width: number, height: number): this {
    const corners = [
      { x, y },
      { x: x + width, y: y + height },
    ]
    this.keep(wider(boxOf(corners), this.lineWidth / 2))
    return this
  }

  fillRect(x: number, y: number, width: number, height: number): this {
    const corners = [
      { x, y },
      { x: x + width, y: y + height },
    ]
    this.keep(boxOf(corners))
    return this
  }

  fillText(text: string, x: number, y: number): this {
    this.text.setText(text)
    this.keep(this.text.getTextInk(x, y))
    return this
  }

  measureText(text: string) {
    this.text.setText(text)
    const { x, y, w, h } = this.text.getBoundingBox()
    return { x, y, width: w, height: h }
  }

  setFont(
    font?: string | FontInfo,
    size?: string | number,
    weight?: string | number,
    style?: string,
  ): this {
    this.text.setFont(font, size, weight, style)
    return this
  }

  getFont(): string {
    return this.text.getFont()
  }

  setLineWidth(width: number): this {
    this.lineWidth = width
    return this
  }

  save(): this {
    const { lineWidth } = this
    this.saved.push({ lineWidth, font: this.text.fontInfo })
    return this
  }

  restore(): this {
    const saved = this.saved.pop()
    if (!saved) return this
    this.lineWidth = saved.lineWidth
    this.text.setFont(saved.font)
    return this
  }

  openRotation(degrees: number, x: number, y: number): void {
    this.turn = { angle: (degrees * Math.PI) / 180, x, y }
  }

  closeRotation(): void {
    this.turn = undefined
  }

  // What follows leaves no ink of its own.

  clear(): void {}
  openGroup(): void {}
  closeGroup(): void {}
  add(): void {}

  clearRect(): this {
    return this
  }

  pointerRect(): this {
    return this
  }

  resize(): this {
    return this
  }

  scale(): this {
    return this
  }

  setFillStyle(): this {
    return this
  }

  setBackgroundFillStyle(): this {
    return this
  }

  setStrokeStyle(): this {
    return this
  }

  setShadowColor(): this {
    return this
  }

  setShadowBlur(): this {
    return this
  }

  setLineCap(): this {
    return this
  }

  setLineDash(): this {
    return this
  }
}

// The boxes of everything a drawing draws.
export function inkOf(draw: (ctx: RenderContext) => void): Box[] {
  const page = new InkContext()
  draw(page)
  return page.boxes
}
