// How many times larger than its own size an element is drawn: `data-larger`
// says it on the box that shows its content so. What the browser says of a
// place on the screen, and how far a box is scrolled, are that much larger
// than the element's own pixels, which it is laid out in.
export function scaleOf(element: HTMLElement): number {
  const box = element.closest<HTMLElement>('[data-larger]')
  return Number(box?.dataset.larger ?? 1)
}
