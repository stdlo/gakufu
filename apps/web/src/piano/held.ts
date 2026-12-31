// Which of a piano's keys are down, and what letting one go writes.

export type Held = {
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

export function struck(held: Held[], midi: number, now: number): Held[] {
  return [...held.filter((key) => key.midi !== midi), { midi, since: now }]
}

export function dropped(held: Held[], midi: number): Held[] {
  return held.filter((key) => key.midi !== midi)
}

// Lets a key go. It writes its note with those of the keys that were played with
// it, which then write nothing as they are let go.
export function letGo(
  held: Held[],
  midi: number,
  now: number,
): { held: Held[]; writes: number[] } {
  const key = held.find((one) => one.midi === midi)
  const others = dropped(held, midi)
  if (!key || key.isWritten) return { held: others, writes: [] }
  const played = others.filter(
    (other) => !other.isWritten && isWith(key, other, now),
  )
  return {
    held: others.map((other) =>
      played.includes(other) ? { ...other, isWritten: true } : other,
    ),
    writes: [midi, ...played.map((other) => other.midi)],
  }
}

// Keeps a key down for a chord that is written once Shift is let go, or takes
// one that is kept off it.
export function keptOrNot(held: Held[], midi: number, wasKept: boolean) {
  return wasKept
    ? dropped(held, midi)
    : held.map((key): Held =>
        key.midi === midi ? { ...key, isKept: true } : key,
      )
}

export function letGoKept(held: Held[]): { held: Held[]; writes: number[] } {
  return {
    held: held.filter(({ isKept }) => !isKept),
    writes: held.filter(({ isKept }) => isKept).map(({ midi }) => midi),
  }
}
