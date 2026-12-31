// Which of a piano's keys are down, and what letting one go writes.

// What a key was pressed with, by which it is let go whatever that would press
// now.
export type Press = {
  // A pointer, a letter, a mouse with Shift, or the MIDI instrument with this
  // id.
  from: string
  // Which of the pointers, the letters, or the instrument's keys it is.
  key: string | number
}

export type Held = Press & {
  midi: number
  // When it went down, on the page's clock in milliseconds.
  since: number
  // Whether it is in a chord that is written, so that letting it go writes
  // nothing more.
  isWritten?: true
  // Whether it stays down until Shift is let go.
  isKept?: true
}

// Keys struck this near to each other are one chord, however soon they are let
// go.
const STRUCK_TOGETHER = 70
// Keys down together this long are one too. A shorter overlap is a hand that
// goes on to the next key before the last one is up.
const HELD_TOGETHER = 150

// Whether a key that is let go now was played with another that is still down.
function isWith(key: Held, other: Held, now: number): boolean {
  const isUnderIt = other.since <= key.since
  return (
    isUnderIt ||
    other.since - key.since <= STRUCK_TOGETHER ||
    now - other.since >= HELD_TOGETHER
  )
}

function isBy(press: Press): (held: Held) => boolean {
  return ({ from, key }) => from === press.from && key === press.key
}

// Puts a key down. One that is down already is now held by the later press.
export function struck(
  held: Held[],
  press: Press,
  midi: number,
  now: number,
): Held[] {
  const others = held.filter((key) => key.midi !== midi)
  return [...others, { ...press, midi, since: now }]
}

export function dropped(held: Held[], press: Press): Held[] {
  const isPressed = isBy(press)
  return held.filter((key) => !isPressed(key))
}

// Lets go of all that is held from somewhere, as when it is unplugged.
export function droppedFrom(held: Held[], from: string): Held[] {
  return held.filter((key) => key.from !== from)
}

// Lets a key go. It writes its note with those of the keys that were played with
// it, which then write nothing as they are let go.
export function letGo(
  held: Held[],
  press: Press,
  now: number,
): { held: Held[]; writes: number[] } {
  const key = held.find(isBy(press))
  const others = dropped(held, press)
  if (!key || key.isWritten) return { held: others, writes: [] }
  const played = others.filter(
    (other) => !other.isWritten && isWith(key, other, now),
  )
  return {
    held: others.map((other) =>
      played.includes(other) ? { ...other, isWritten: true } : other,
    ),
    writes: [key.midi, ...played.map((other) => other.midi)],
  }
}

// Keeps a key down for a chord that is written once Shift is let go.
export function kept(held: Held[], midi: number): Held[] {
  return held.map((key): Held =>
    key.midi === midi ? { ...key, isKept: true } : key,
  )
}

// Lets go of what Shift kept, but for what another key has written with it.
export function letGoKept(held: Held[]): { held: Held[]; writes: number[] } {
  return {
    held: held.filter(({ isKept }) => !isKept),
    writes: held
      .filter(({ isKept, isWritten }) => isKept && !isWritten)
      .map(({ midi }) => midi),
  }
}
