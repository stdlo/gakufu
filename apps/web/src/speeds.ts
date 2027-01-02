// The speeds that a score can be played at, as parts of its own.

export const SLOWEST = 0.4
export const FASTEST = 1.5
export const SPEED_STEP = 0.05

export function percentOf(speed: number): string {
  return `${Math.round(speed * 100)}%`
}

// A tenth of the score's own speed faster or slower, as far as it goes.
export function steppedSpeed(speed: number, by: 1 | -1): number {
  const next = Math.min(FASTEST, Math.max(SLOWEST, speed + by / 10))
  return Math.round(next * 20) / 20
}
