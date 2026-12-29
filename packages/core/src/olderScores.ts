// A score an older Gakufu made, as this one holds it.

import { produce } from 'immer'
import { SCHEMA_VERSION, type Event, type Score } from './model.ts'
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
          const events = places.map(
            ({ measure, event }): Event | undefined =>
              measures[measure]?.voices[voice]?.events[event],
          )
          events.forEach((event, index) => {
            for (const lyric of event?.lyrics ?? []) {
              const end = places.findIndex(
                ({ isJoined }, at) =>
                  at > index &&
                  (!isJoined ||
                    events[at]?.lyrics?.some(
                      ({ verse }) => verse === lyric.verse,
                    )),
              )
              const heldOver = (end === -1 ? places.length : end) - index - 1
              if (heldOver > 0) lyric.heldOver = heldOver
            }
          })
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
