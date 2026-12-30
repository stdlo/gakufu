// Whether the open score is from a link and not in the library, so that no
// change of it is saved. It stands apart from the open editor, since what the
// page says when the app has stopped is there from the start, and the editor
// is not.

let unkept = false

export function isUnkept(): boolean {
  return unkept
}

export function setUnkept(isIt: boolean): void {
  unkept = isIt
}
