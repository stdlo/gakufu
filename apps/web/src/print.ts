// Printing a score from the library: it has to be open and drawn first.
// The browser's print window is also where a PDF is saved from.

let wanted: string | undefined

// Opens a score and has it printed once it is on the page.
export function printWhenOpen(id: string): void {
  wanted = id
  location.hash = `#/score/${encodeURIComponent(id)}`
}

// Whether the score now open was asked to be printed. It is asked once.
export function takePrintRequest(id: string): boolean {
  const isWanted = wanted === id
  wanted = undefined
  return isWanted
}

// Forgets a request whose score never opened, so that opening it later
// in the ordinary way prints nothing.
export function dropPrintRequest(): void {
  wanted = undefined
}
