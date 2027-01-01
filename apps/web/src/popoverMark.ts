// Tells the stylesheet that a popover is open, as `data-popover` on the root
// of the page. A rule that looked for one itself, with `:has()` on the root or
// the body, would have the browser look through the whole page again at every
// change in it.

let open = 0

function change(by: number): void {
  open += by
  document.documentElement.toggleAttribute('data-popover', open > 0)
}

// Marks the root until what it returns is called. Several may ask at a time,
// as a popover that opens while another closes.
export function markPopoverOpen(): () => void {
  change(1)
  let isAsked = true
  return () => {
    if (isAsked) change(-1)
    isAsked = false
  }
}
