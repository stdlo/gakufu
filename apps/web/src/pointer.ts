// What the app says of what to press: a keyboard's key where the main
// pointer is a mouse, and the button a finger presses where it is a finger.

// Whose words a sentence uses for what is pressed.
export type By = 'keys' | 'touch'

// A sentence that names something to press, in the words of each.
export type Told = Record<By, string>

export function pressedBy(): By {
  return window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'
}

// A sentence as it is said on this device.
export function inWords(told: Told | string): string {
  return typeof told === 'string' ? told : told[pressedBy()]
}
