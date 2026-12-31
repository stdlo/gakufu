// How far one pitch is over another, in hundredths of a semitone.
export function centsBetween(from: number, to: number): number {
  return 1200 * Math.log2(to / from)
}
