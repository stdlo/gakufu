// Keeps a click from leaving the focus on a bar's button, where the next
// Space, meant to play, would press the button again. The button is
// still reached and pressed from the keyboard.
export function keepFocus(event: React.PointerEvent): void {
  event.preventDefault()
}
