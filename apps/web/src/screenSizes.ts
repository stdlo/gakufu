// The sizes that a phone and the smallest window are known by, in pixels.

// The smallest that a window is made, by hand or to keep clear of something.
export const LEAST_WIDTH = 300
export const LEAST_HEIGHT = 140

// A phone, held either way, or a window as small as one.
export function isPhoneSized(width: number, height: number): boolean {
  return width <= 800 || height <= 500
}
