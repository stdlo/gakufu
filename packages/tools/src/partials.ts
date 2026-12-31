// The fundamental of a string by its overtones. A stiff string's overtones lie
// a little higher than whole times its fundamental, each by more than the one
// under it, so that they are only of use with how stiff the string is:
// overtone n is n f √(1 + b n²).

import { centsBetween } from './cents.ts'

// One frequency in a sound, and how strong it is.
export type Partial = { hertz: number; power: number }

type Overtone = Partial & { times: number }

const MOST_OVERTONES = 10
// An overtone is looked for this near to where it should be, as a share of the
// fundamental.
const NEAR = 0.2
// One this much weaker than the strongest, in power, is not to be told from
// noise.
const TOO_WEAK = 1e-5
// A stiffer string than any on a piano, but for its last few keys, of which one
// overtone at most is heard.
const STIFFEST = 0.03
// One that is this far from where the others put it, in cents, is another
// string's.
const ASTRAY_CENTS = 8
// Where the overtones would have the fundamental this far from what was heard,
// the weak ones are none of the string's.
const STRAINED_CENTS = 60

function placeOf(times: number, first: number, stiffness: number): number {
  return times * first * Math.sqrt(1 + stiffness * times * times)
}

// The fundamental and the stiffness that fit the overtones best, with the
// stronger and the higher ones, whose place is known better, counting for more.
function fit(overtones: Overtone[]): { first: number; stiffness: number } {
  let [weights, x, y, xx, xy] = [0, 0, 0, 0, 0]
  for (const { hertz, power, times } of overtones) {
    const square = times * times
    const weight = power * square
    const height = (hertz / times) ** 2
    weights += weight
    x += weight * square
    y += weight * height
    xx += weight * square * square
    xy += weight * square * height
  }
  const spread = weights * xx - x * x
  const slope = spread > 0 ? (weights * xy - x * y) / spread : 0
  const level = (y - slope * x) / weights
  const stiffness = slope / level
  const isString =
    overtones.length >= 3 && stiffness > 0 && stiffness <= STIFFEST
  return isString
    ? { first: Math.sqrt(level), stiffness }
    : { first: Math.sqrt(y / weights), stiffness: 0 }
}

// The fundamental near `hertz`, given the loudest frequency between two.
export function fundamentalOf(
  hertz: number,
  peak: (from: number, to: number) => Partial | undefined,
): number | undefined {
  const overtones: Overtone[] = []
  let fitted = { first: hertz, stiffness: 0 }
  for (let times = 1; times <= MOST_OVERTONES; times += 1) {
    const place = placeOf(times, fitted.first, fitted.stiffness)
    const found = peak(place - NEAR * hertz, place + NEAR * hertz)
    if (!found) continue
    overtones.push({ ...found, times })
    const strongest = Math.max(...overtones.map(({ power }) => power))
    const heard = overtones.filter(({ power }) => power > strongest * TOO_WEAK)
    fitted = fit(heard)
    if (Math.abs(centsBetween(hertz, fitted.first)) > STRAINED_CENTS) {
      fitted = { first: hertz, stiffness: 0 }
    }
  }
  const [strongest] = overtones.toSorted((a, b) => b.power - a.power)
  if (!strongest) return undefined
  const kept = overtones.filter(({ power, times, hertz: at }) => {
    const place = placeOf(times, fitted.first, fitted.stiffness)
    return (
      power > strongest.power * TOO_WEAK &&
      Math.abs(centsBetween(place, at)) < ASTRAY_CENTS
    )
  })
  const { first, stiffness } = fit(kept)
  const fundamental = placeOf(1, first, stiffness)
  return Math.abs(centsBetween(hertz, fundamental)) < STRAINED_CENTS
    ? fundamental
    : strongest.hertz / strongest.times
}
