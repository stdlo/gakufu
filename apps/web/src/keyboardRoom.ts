// The room a phone's keyboard leaves. It comes up over the page without
// making it less high, so the bars at the foot of the editor, and the box
// that is typed in, would be behind it.

// Less high by this many CSS pixels, the screen has a keyboard on it. A
// browser's own bars, which come and go, are lower.
const KEYBOARD_HEIGHT = 120

// Says in the stylesheet's variables which part of the page is in sight while
// a keyboard is up, and stops when the function it returns is called.
export function keepOffKeyboard(): (() => void) | undefined {
  const seen = window.visualViewport
  if (!seen) return undefined
  const root = document.documentElement
  const clear = () => {
    root.style.removeProperty('--seen-height')
    root.style.removeProperty('--seen-top')
  }
  const fit = () => {
    // Two fingers that zoom also leave less of the page in sight.
    const isZoomed = seen.scale > 1.01
    if (isZoomed || root.clientHeight - seen.height < KEYBOARD_HEIGHT) {
      return clear()
    }
    const height = `${seen.height}px`
    const isNew = root.style.getPropertyValue('--seen-height') !== height
    root.style.setProperty('--seen-height', height)
    root.style.setProperty('--seen-top', `${seen.offsetTop}px`)
    if (isNew) document.activeElement?.scrollIntoView({ block: 'nearest' })
  }
  seen.addEventListener('resize', fit)
  seen.addEventListener('scroll', fit)
  return () => {
    seen.removeEventListener('resize', fit)
    seen.removeEventListener('scroll', fit)
    clear()
  }
}
