// A link of the app is pressed as a button is. Left to the browser, a drag on
// one, as on a row of the library, would carry its address out of the window
// as a web page's.
export function keepLinksIn(): void {
  document.addEventListener('dragstart', (event) => {
    const { target } = event
    if (target instanceof Element && target.closest('a[href^="#"]')) {
      event.preventDefault()
    }
  })
}
