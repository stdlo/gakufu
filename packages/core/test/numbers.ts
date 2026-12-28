// The same numbers in the same order on every run, each from 0 up to `count`.
export function numbersFrom(seed: number): (count: number) => number {
  let state = seed
  return (count) => {
    state = (state * 1664525 + 1013904223) % 2 ** 32
    return Math.floor((state / 2 ** 32) * count)
  }
}
