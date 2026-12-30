// The strum patterns a player learns first, to add to a song that has none.

import type { TimeSignature } from '@gakufu/core'
import type { Stroke, StrumPattern } from '@gakufu/song'

type Common = Pick<StrumPattern, 'division' | 'strokes'>

function of(division: Common['division'], letters: string): Common {
  const strokes = Array.from(letters, (letter): Stroke => {
    if (letter === 'D') return 'down'
    return letter === 'U' ? 'up' : 'ring'
  })
  return { division, strokes }
}

const IN_FOUR = [
  of(4, 'DDDD'),
  of(8, 'DUDUDUDU'),
  of(8, 'D-DU-UDU'),
  of(8, 'D-DUD-DU'),
]
const IN_THREE = [of(4, 'DDD'), of(8, 'DUDUDU'), of(8, 'D-DUDU')]
const IN_SIX = [of(8, 'DDDDDD'), of(8, 'D-DU-U'), of(8, 'D-DDUD')]

// Those that go with a time, the plainest first.
export function commonStrums({ beats, beatType }: TimeSignature): Common[] {
  if (beatType === 8) return IN_SIX
  return beats % 3 === 0 ? IN_THREE : IN_FOUR
}
