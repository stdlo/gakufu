// What was changed, step by step, to go back over and forward again.

export type History<Value> = {
  // The oldest first.
  past: Value[]
  now: Value
  // The next one first.
  future: Value[]
}

// Each step holds only what it changed, since the rest is shared, and more
// steps than this are never gone back over.
const MOST = 500

// Whether nothing in one value is other than in the other: they are the same, or
// all of their fields are.
function isSame(one: object, other: object): boolean {
  if (one === other) return true
  const fields = Object.entries(one)
  const others = new Map(Object.entries(other))
  return (
    fields.length === others.size &&
    fields.every(([name, value]) => others.get(name) === value)
  )
}

export function begun<Value>(now: Value): History<Value> {
  return { past: [], now, future: [] }
}

// A change that changes nothing is no step, and leaves what can be redone.
export function changed<Value extends object>(
  history: History<Value>,
  next: Value,
): History<Value> {
  const { past, now } = history
  if (isSame(now, next)) return history
  return { past: [...past, now].slice(-MOST), now: next, future: [] }
}

export function undone<Value>(history: History<Value>): History<Value> {
  const { past, now, future } = history
  const before = past.at(-1)
  if (before === undefined) return history
  return { past: past.slice(0, -1), now: before, future: [now, ...future] }
}

export function redone<Value>(history: History<Value>): History<Value> {
  const { past, now, future } = history
  const [next] = future
  if (next === undefined) return history
  return { past: [...past, now], now: next, future: future.slice(1) }
}
