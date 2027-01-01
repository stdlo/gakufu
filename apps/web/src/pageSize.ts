// Ctrl with the wheel, which is also how a browser reports a pinch on a
// trackpad, makes a web page larger, bars and all. No application does: it
// makes larger what is read, which `larger.ts` does where the pointer is
// over the music, and nothing anywhere else. The browser's own keys for the
// size of the page are left to it.
export function keepPageSize(): void {
  window.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey) event.preventDefault()
    },
    { passive: false },
  )
}
