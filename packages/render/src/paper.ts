// What one system is drawn on: its SVG, and which of the drawing is whose, so
// that what is drawn there already is not drawn again.

import { SVGContext, type RenderContext } from 'vexflow/bravura'

// VexFlow copies all that its context holds at each save, and again at each
// restore, in a way that is made for deep values. Here both hold only plain
// ones.
class PaperContext extends SVGContext {
  override save(): this {
    this.stateStack.push({
      font: this.fontCSSString,
      state: { ...this.state },
      attributes: { ...this.attributes },
    })
    return this
  }

  override restore(): this {
    const saved = this.stateStack.pop()
    if (!saved) return this
    this.state = saved.state
    this.attributes = saved.attributes
    this.fontCSSString = saved.font ?? ''
    return this
  }
}

// Something drawn on a system, apart from the rest of it. `of` is what it is a
// drawing of: as long as that is the same object, its drawing is the same.
export type Piece = { of: object; draw: (ctx: RenderContext) => void }

export class Paper {
  // Where everything on it goes by, as its maker says it.
  readonly place: string
  private readonly context: PaperContext
  private drawn = new Map<object, ChildNode[]>()

  // Takes the place of whatever `element` holds.
  constructor(
    element: HTMLDivElement,
    place: string,
    size: { width: number; height: number; scale: number },
  ) {
    this.place = place
    element.replaceChildren()
    this.context = new PaperContext(element)
    this.context.resize(size.width, size.height)
    this.context.scale(size.scale, size.scale)
  }

  // Shows these pieces, one over another in their order, and nothing else. One
  // that was there before stays in the page as it is.
  show(pieces: Piece[]): void {
    const { svg } = this.context
    const before = this.drawn
    this.drawn = new Map(
      pieces.map(({ of, draw }) => [of, before.get(of) ?? this.add(draw)]),
    )
    for (const [of, nodes] of before) {
      if (!this.drawn.has(of)) for (const node of nodes) node.remove()
    }
    let next = svg.firstChild
    for (const node of [...this.drawn.values()].flat()) {
      if (node === next) next = node.nextSibling
      else svg.insertBefore(node, next)
    }
  }

  // Draws something after all that is there, and gives back what it is made of.
  // VexFlow leaves the font of one thing set for the next, which is not for
  // another piece to go by.
  private add(draw: Piece['draw']): ChildNode[] {
    const { svg } = this.context
    const from = svg.childNodes.length
    this.context.save()
    draw(this.context)
    this.context.restore()
    return [...svg.childNodes].slice(from)
  }
}
