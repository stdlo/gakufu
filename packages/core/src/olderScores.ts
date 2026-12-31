// A score an older Gakufu made, as this one holds it.

import { produce } from 'immer'
import { SCHEMA_VERSION, type Score } from './model.ts'
import { sungIn } from './sungPlaces.ts'

// A score as its version made it, which says what its fields mean.
export type VersionedScore = Omit<Score, 'schemaVersion'> & {
  schemaVersion: number
}

// Before version 3 a syllable was held along the notes that a slur or tie
// joined to its own, up to the verse's next syllable: its line was drawn
// there, and the verse's text had it held there. Each syllable now says so
// itself.
function heldAlongSlurs(score: VersionedScore): VersionedScore {
  return produce(score, (draft) => {
    for (const { staves } of draft.parts) {
      for (const { measures } of staves) {
        const voices = Math.max(...measures.map(({ voices }) => voices.length))
        for (let voice = 0; voice < voices; voice += 1) {
          const places = sungIn(measures, voice)
          // From the last to the first: where the notes joined to a place end,
          // and the next words of each verse among them.
          let end = places.length
          const next = new Map<number, number>()
          for (const [index, place] of [...places.entries()].toReversed()) {
            const { measure, event, isJoined } = place
            const { lyrics = [] } =
              measures[measure]?.voices[voice]?.events[event] ?? {}
            for (const lyric of lyrics) {
              const heldOver = (next.get(lyric.verse) ?? end) - index - 1
              if (heldOver > 0) lyric.heldOver = heldOver
            }
            for (const { verse } of lyrics) next.set(verse, index)
            if (!isJoined) {
              end = index
              next.clear()
            }
          }
        }
      }
    }
  })
}

// A score of any version that is opened, as one of this version.
export function fromOlderVersion(score: VersionedScore): Score {
  const held = score.schemaVersion < 3 ? heldAlongSlurs(score) : score
  return { ...held, schemaVersion: SCHEMA_VERSION }
}
