// Keeps what stands still from being seen through what lies over it. A look may
// make whatever opens over the page see-through, for the page to show in it. A
// bar or a button under it would show there too, as a patch that belongs to
// neither. So each is cut out just where something lies over it, as it would be
// hidden by something solid, and stays as it is beside that.

// What lies over the page says which of these it is in `data-lies-over`, the
// lowest first: a line that is said, what opens over the page, a notice, and
// what the browser keeps over all else. Each shows nothing of what stands still,
// nor of what comes before it here. The same attribute makes it see-through in
// `looks/sheer.css`, so that nothing is the one without the other.
const LAYERS = ['said', 'opened', 'notice', 'top']
const LIES_OVER = '[data-lies-over]'

// What stands still while the page is scrolled. A box that draws nothing of its
// own stands for what is in it, each of which may be see-through itself.
const STILL = `.bar:not([data-bare]), .pod, .pod > *, .steps > *, .find-field,
  .list-steps > *, .foot, .foot > *, .cells, .report, .list-bar, .side, .song-head, .song-foot,
  .library > header, .library > header > *, .choosing-bar, .cut-page > header`

const CORNERS = [
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
]

// How far inside the edge of what lies over it something is cut, in CSS pixels.
// A cut may be a frame behind what moves over it, and its edge may be a hard one,
// so that edge is kept under what lies over it.
const UNDER_EDGE = 2

// How far round a box its shadow may reach, in CSS pixels, which is left too.
// Chromium leaves parts of the page undrawn where a clip reaches much further.
const SHADOW = 60

interface Cover {
  element: Element
  box: DOMRect
  layer: number
}

function isOver(one: DOMRect, other: DOMRect): boolean {
  return (
    one.left < other.right &&
    other.left < one.right &&
    one.top < other.bottom &&
    other.top < one.bottom
  )
}

function layerOf(element: HTMLElement): number {
  return LAYERS.indexOf(element.dataset.liesOver ?? '')
}

// What lies over the page now, the lowest first. What is closed has no size.
function covers(): Cover[] {
  return [...document.querySelectorAll<HTMLElement>(LIES_OVER)]
    .map((element) => ({
      element,
      box: element.getBoundingClientRect(),
      layer: layerOf(element),
    }))
    .filter(({ box }) => box.width > 0 && box.height > 0)
    .sort((one, other) => one.layer - other.layer)
}

// Just inside the edge of what lies over a box, as a path from that box's corner.
function edgeOf({ element, box }: Cover, { left, top }: DOMRect): string {
  const style = getComputedStyle(element)
  const [a = 0, b = 0, c = 0, d = 0] = CORNERS.map((corner) => {
    const radius = style.getPropertyValue(corner)
    const size = parseFloat(radius)
    const own = radius.endsWith('%') ? (size / 100) * box.width : size
    return Math.max(0, own - UNDER_EDGE)
  })
  const x = box.left - left + UNDER_EDGE
  const y = box.top - top + UNDER_EDGE
  const right = box.right - left - UNDER_EDGE
  const bottom = box.bottom - top - UNDER_EDGE
  return `M${x + a} ${y}H${right - b}A${b} ${b} 0 0 1 ${right} ${y + b}V${bottom - c}A${c} ${c} 0 0 1 ${right - c} ${bottom}H${x + d}A${d} ${d} 0 0 1 ${x} ${bottom - d}V${y + a}A${a} ${a} 0 0 1 ${x + a} ${y}Z`
}

// What is left of something that stands still under what lies over it, or
// nothing where it is all in sight.
function leftOf(still: HTMLElement, over: Cover[]): string | undefined {
  const own = layerOf(still)
  const box = still.getBoundingClientRect()
  const above = over.filter(
    (cover) =>
      cover.layer > own &&
      isOver(cover.box, box) &&
      !still.contains(cover.element),
  )
  // Where two lie over each other the upper one alone is cut round, since what
  // two paths share would be left in.
  const cut = above.filter(
    (cover, at) =>
      !above.slice(at + 1).some((upper) => isOver(upper.box, cover.box)),
  )
  if (cut.length === 0) return undefined
  const edges = cut.map((cover) => edgeOf(cover, box)).join('')
  const right = box.width + SHADOW
  const bottom = box.height + SHADOW
  return `path(evenodd, 'M${-SHADOW} ${-SHADOW}H${right}V${bottom}H${-SHADOW}Z${edges}')`
}

// Cuts out what stands still wherever something see-through lies over it, from
// now on. It looks again at the next frame after anything opened, closed, moved,
// or changed its size, and at each frame while what lies over the page moves by
// itself.
export function cutUnderSheer(): void {
  let over: Cover[] = []
  let isDue = false
  const sizes = new ResizeObserver(lookSoon)

  function lookSoon() {
    if (isDue) return
    isDue = true
    requestAnimationFrame(() => {
      isDue = false
      look()
    })
  }

  function look() {
    const were = new Set(over.map(({ element }) => element))
    const isSheer = document.documentElement.dataset.look === 'sheer'
    over = isSheer ? covers() : []
    if (over.length === 0 && were.size === 0) return
    for (const { element } of over) {
      if (!were.delete(element)) sizes.observe(element)
    }
    for (const closed of were) sizes.unobserve(closed)
    const stands = `${STILL}, ${LIES_OVER}`
    for (const still of document.querySelectorAll<HTMLElement>(stands)) {
      const left = leftOf(still, over)
      still.toggleAttribute('data-cut', left !== undefined)
      if (left) still.style.setProperty('--cut', left)
      else still.style.removeProperty('--cut')
    }
    // The plate of a circle moves with the circle.
    const isMoving = over.some(({ element }) =>
      (element.closest('.circle-layer') ?? element)
        .getAnimations({ subtree: true })
        .some(({ playState }) => playState === 'running'),
    )
    if (isMoving) lookSoon()
  }

  const lookIfOpen = () => {
    if (over.length > 0) lookSoon()
  }
  // While nothing lies over the page only what comes to do so matters, and the
  // page, which changes at every note, is not looked through each time.
  const comesOver = (node: Node) =>
    node instanceof Element &&
    (node.matches(LIES_OVER) || node.querySelector(LIES_OVER) !== null)
  new MutationObserver((changes) => {
    const matters = changes.some(
      ({ type, addedNodes }) =>
        type === 'attributes' || [...addedNodes].some(comesOver),
    )
    if (over.length > 0 || matters) lookSoon()
  }).observe(document, {
    subtree: true,
    childList: true,
    attributeFilter: ['data-look'],
  })
  // A popover says that it opens or closes to itself alone.
  document.addEventListener('beforetoggle', lookSoon, { capture: true })
  for (const moved of ['pointermove', 'pointerup', 'pointercancel', 'scroll']) {
    document.addEventListener(moved, lookIfOpen, { capture: true })
  }
  window.addEventListener('resize', lookIfOpen)
}
