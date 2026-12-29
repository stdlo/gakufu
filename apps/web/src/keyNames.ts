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
  PageUp: 'PgUp',
  PageDown: 'PgDn',
}

// The same keys in words.
const KEY_WORDS: Record<string, string> = {
  ...KEY_NAMES,
  Backspace: 'Backspace',
  ArrowLeft: 'Left arrow',
  ArrowRight: 'Right arrow',
  ArrowUp: 'Up arrow',
  ArrowDown: 'Down arrow',
  PageUp: 'Page Up',
  PageDown: 'Page Down',
}

// What Ctrl is called on this device: a Mac's keyboard has the Command key
// for it.
function controlName(): string {
  return /Mac|iP/.test(navigator.platform) ? '⌘' : 'Ctrl'
}

// A key as it is shown everywhere, from how commands name it: 'Ctrl+←'.
export function keyName(key: string, control = controlName()): string {
  return named(key, KEY_NAMES, control)
}

// A key as a sentence says it, which a screen reader may read aloud, and it
// may have no word for a sign: 'Ctrl+Left arrow'.
export function keyInWords(key: string): string {
  return named(key, KEY_WORDS, controlName() === '⌘' ? 'Command' : 'Ctrl')
}

function named(
  key: string,
  names: Record<string, string>,
  control: string,
): string {
  const plain = key.replace(/^((Ctrl|Alt|Shift)\+)+(?=.)/, '')
  const held = key.slice(0, key.length - plain.length)
  return held.replace('Ctrl', control) + (names[plain] ?? plain)
}
