import type { ReadMeasure } from './readMeasures.ts'

// How sure the engine was of the measure at `index`, from 0 to 1, or
// undefined when nothing in it is graded.
//
// The engine grades each symbol, not the measure. A measure is wrong as
// soon as one symbol in it is, so it takes its lowest grade: an average
// hides one bad symbol among thirty good ones. The grades can't see a
// rhythm that doesn't add up, the surest sign of a misread measure, so that
// halves the number.
//
// Measured on two public-domain piano pieces against their MIDI files, each
// read clean, at low resolution, and as a noisy, tilted scan (195
// measures): the 42 measures whose rhythm didn't add up were all wrong, as
// were 61 of the 65 at 0.6 or less, and 31 of the 130 above it.
export function confidenceAt(
  measures: ReadMeasure[],
  index: number,
): number | undefined {
  const lowest = measures[index]?.lowestGrade
  if (lowest === undefined) return undefined
  return rhythmAddsUp(measures, index) ? lowest : lowest / 2
}

function rhythmAddsUp(measures: ReadMeasure[], index: number): boolean {
  const measure = measures[index]
  if (!measure) return true
  if (measure.abnormal) return false
  // The engine leaves a measure that is only a little short unmarked. A
  // short one is right where music starts or ends part way through a
  // measure: at either end of the score, and on both sides of a repeat.
  const startsMusic =
    index === 0 ||
    measure.repeatOnLeft ||
    measures[index - 1]?.repeatOnRight === true
  const endsMusic =
    index === measures.length - 1 ||
    measure.repeatOnRight ||
    measures[index + 1]?.repeatOnLeft === true
  return measure.fullLength || startsMusic || endsMusic
}
