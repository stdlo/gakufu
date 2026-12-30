// What has happened to the page's sound lately, for the user to pass on
// when it fails on a device no one else has at hand. It says nothing of
// what is played.

const MOST_KEPT = 40

let kept: string[] = []

export function noteSound(what: string): void {
  const time = new Date().toTimeString().slice(0, 8)
  kept = [...kept, `${time} ${what}`].slice(-MOST_KEPT)
}

// The oldest first.
export function soundLog(): readonly string[] {
  return kept
}
