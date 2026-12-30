// The room a phone's keyboard leaves. It comes up over the page without making
// it less high, so what is at the foot of the page, and the field that is typed
// in, would be behind it. Safari then pushes the whole page up, until the field
// is in the middle of what is left, and the bars go with it. Here the page is
// laid out in the room there is, the field is scrolled to in what holds it, and
// the push is taken back.

// Less high by this many CSS pixels, the screen has a keyboard on it. A
// browser's own bars, which come and go, are lower.
const KEYBOARD_HEIGHT = 120

// The field that is typed in, if one is.
function typedIn(): HTMLElement | undefined {
  const { activeElement } = document
  const isField =
    activeElement instanceof HTMLElement &&
    activeElement.matches('input, select, textarea')
  return isField ? activeElement : undefined
}

// Says in the stylesheet's variables which part of the page is in sight while
// a keyboard is up, for as long as the app is open.
export function keepOffKeyboard(): void {
  const seen = window.visualViewport
  if (!seen) return
  const root = document.documentElement

  // Two fingers on a trackpad that zoom also leave less of the page in sight.
  const hasKeyboard = () =>
    seen.scale <= 1.01 && root.clientHeight - seen.height >= KEYBOARD_HEIGHT

  function fit(view: VisualViewport): void {
    const wasUp = root.hasAttribute('data-keyboard')
    if (!hasKeyboard()) {
      if (!wasUp) return
      root.removeAttribute('data-keyboard')
      root.style.removeProperty('--seen-height')
      root.style.removeProperty('--seen-top')
      window.scrollTo(0, 0)
      return
    }
    const height = `${view.height}px`
    const isNew = root.style.getPropertyValue('--seen-height') !== height
    root.toggleAttribute('data-keyboard', true)
    root.style.setProperty('--seen-height', height)
    root.style.setProperty('--seen-top', `${view.offsetTop}px`)
    const field = typedIn()
    if (isNew) field?.scrollIntoView({ block: 'nearest' })
    // The field stays where the push has it if nothing else brings it into
    // sight, as in a box that is higher than the room.
    const bottom = (field?.getBoundingClientRect().bottom ?? 0) - view.offsetTop
    if (bottom <= view.height) window.scrollTo(0, 0)
  }

  seen.addEventListener('resize', () => fit(seen))
  seen.addEventListener('scroll', () => fit(seen))
}
