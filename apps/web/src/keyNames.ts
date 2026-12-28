// What a key is called wherever the app shows one.

// The keys that are not shown by the names the browser has for them.
const KEY_NAMES: Record<string, string> = {
  ' ': 'Space',
  Escape: 'Esc',
  Backspace: '⌫',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
}

// What Ctrl is called on this device: a Mac's keyboard has the Command key
// for it.
function controlName(): string {
  return /Mac|iP/.test(navigator.platform) ? '⌘' : 'Ctrl'
}

// A key as it is shown everywhere, from how commands name it: 'Ctrl+←'.
export function keyName(key: string, control = controlName()): string {
  const plain = key.replace(/^((Ctrl|Alt|Shift)\+)+(?=.)/, '')
  const held = key.slice(0, key.length - plain.length)
  return held.replace('Ctrl', control) + (KEY_NAMES[plain] ?? plain)
}
