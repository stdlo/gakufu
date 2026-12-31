// The page of the open score, for a key or a button to turn it.

type Turner = {
  turn: (direction: 1 | -1) => boolean
  topMeasure: () => number | undefined
}

let turner: Turner | undefined

// Says what turns the open score's page, or that no score is open.
export function setTurner(turns: Turner | undefined): void {
  turner = turns
}

// The first measure of the line at the top of the screen, or nothing while the
// page's own top is there.
export function topMeasure(): number | undefined {
  return turner?.topMeasure()
}

// Turns the page a screenful on or back. False when there is nowhere to
// turn to: at the score's end, or at its top.
export function turnPage(direction: 1 | -1): boolean {
  return turner?.turn(direction) ?? false
}
