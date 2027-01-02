// The circle as it goes. What closes it takes it off the page at once, so that
// nothing waits for how it goes, and a picture of it that no finger, key, or
// screen reader finds moves in its place.

import { between, placeOf, type Point, type Way } from './ring.ts'

// Has a circle go to a point, given from its middle, from however far it had
// opened, or a choice that is made on it go there by itself, while the rest
// fades. `goal` finds the point as the next frame is drawn, since a choice may
// move what it changes. How they move is in the stylesheet. For a person who
// asked for less motion the circle is only gone.
export function part(
  circle: HTMLElement,
  goal: () => Point,
  chosen?: Way,
): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  for (const motion of circle.getAnimations({ subtree: true })) {
    motion.commitStyles()
  }
  const picture = document.createElement('div')
  picture.className = 'circle-layer circle-parting'
  picture.inert = true
  picture.append(circle.cloneNode(true))
  // Nothing is cut out under it any more, which would trail behind it as it goes.
  picture.querySelector('[data-lies-over]')?.removeAttribute('data-lies-over')
  // The words go at once, clear of those of a circle that takes its place.
  for (const word of picture.querySelectorAll('.word')) word.remove()
  picture.addEventListener('animationend', () => {
    const motions = picture.getAnimations({ subtree: true })
    if (motions.every(({ playState }) => playState === 'finished')) {
      picture.remove()
    }
  })
  requestAnimationFrame(() => {
    const to = goal()
    const rest = picture.querySelector<HTMLElement>('.circle')
    if (!rest) return
    rest.style.transformOrigin = `${to.x}px ${to.y}px`
    if (chosen) takeOut(rest, chosen, to)
    document.body.append(picture)
  })
}

// Puts the choice that was made in a circle of its own, which doesn't fade with
// the rest, and says how far it is from there to where it goes.
function takeOut(rest: HTMLElement, chosen: Way, to: Point): void {
  const choice = rest.querySelector<HTMLElement>(`[data-way='${chosen}']`)
  if (!choice) return
  const alone = document.createElement('div')
  alone.className = 'circle is-chosen'
  alone.style.left = rest.style.left
  alone.style.top = rest.style.top
  const { x, y } = between(placeOf(chosen), to)
  choice.style.setProperty('--to-x', `${x}px`)
  choice.style.setProperty('--to-y', `${y}px`)
  alone.append(choice)
  rest.after(alone)
}
