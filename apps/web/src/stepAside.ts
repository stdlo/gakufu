// What syncing asks of the editors that have a score open: to let go of it
// for a moment, so that another device's change can take its place. The
// editor and what syncs are fetched apart, and this is what both have.

let listener: ((id: string) => void) | undefined

// Sets what this page's editor does when it is asked for the score with an
// id, or with none given that no editor is open.
export function onAskedAside(asked: ((id: string) => void) | undefined): void {
  listener = asked
}

export function askAside(id: string): void {
  listener?.(id)
}
