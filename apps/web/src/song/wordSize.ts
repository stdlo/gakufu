// The size of a song's words, in the steps there are of it.

import { onPinch } from '../pinching.ts'
import { CHOICES, chooseSetting, getSettings } from '../settings.ts'

// The size that is so many steps from another, or nothing past the largest and
// the smallest.
export function sizeFrom(size: string, steps: number): string | undefined {
  const sizes = CHOICES.songSize
  return sizes[sizes.findIndex((one) => one === size) + steps]
}

export function changeSize(size: string, steps: 1 | -1): void {
  const next = sizeFrom(size, steps)
  if (next) chooseSetting('songSize', next)
}

// Lets two fingers on the sheet make its words larger and smaller, as the
// buttons do: they then break into lines anew, and none is wider than the
// screen. Stops when the function it returns is called.
export function sizeWithFingers(sheet: HTMLElement): () => void {
  let from = { apart: 1, size: 1 }
  return onPinch(sheet, {
    begin({ apart }) {
      from = { apart, size: Number(getSettings().songSize) }
    },
    follow({ apart }) {
      const wanted = (from.size * apart) / from.apart
      const off = (size: string) => Math.abs(Number(size) - wanted)
      const nearest = CHOICES.songSize.reduce((best, size) =>
        off(size) < off(best) ? size : best,
      )
      if (nearest !== getSettings().songSize) {
        chooseSetting('songSize', nearest)
      }
    },
  })
}
