import { isRest, type Score } from '@gakufu/core'

export function hasNotes(score: Score): boolean {
  return score.parts.some((part) =>
    part.staves.some((staff) =>
      staff.measures.some((measure) =>
        measure.voices.some((voice) =>
          voice.events.some((event) => !isRest(event)),
        ),
      ),
    ),
  )
}
