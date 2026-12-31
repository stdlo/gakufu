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

export function begun<Value>(now: Value): History<Value> {
  return { past: [], now, future: [] }
}

export function changed<Value>(
  { past, now, future }: History<Value>,
  next: Value,
): History<Value> {
  if (next === now) return { past, now, future }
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
