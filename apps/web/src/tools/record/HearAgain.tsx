import type { Instrument } from '@gakufu/core'
import type { Likeness } from '@gakufu/tools'
import { PLAYED } from '../toolSettings.ts'
import { isOneLine, type Played, type Recorded } from './takes.ts'

const DOUBTS: Record<Recorded, string> = {
  voice: 'This doesn’t sound whistled or sung.',
  recorder: 'This doesn’t sound like a recorder.',
  guitar: 'This doesn’t sound like a guitar.',
  piano: 'This doesn’t sound like a piano.',
}

// What a take may have been played on instead, where its sound is plainly not
// that of what it was heard as. One for a score was most likely played on the
// score's own instrument.
function othersFor(
  heardAs: Recorded,
  like: Likeness | undefined,
  own: Instrument | undefined,
): Recorded[] {
  const isMistaken = like === (isOneLine(heardAs) ? 'strings' : 'breath')
  if (!isMistaken) return []
  const others: Recorded[] = isOneLine(heardAs)
    ? ['guitar', 'piano']
    : ['voice', 'recorder']
  const ofScore = others.filter((other) => other === own)
  return ofScore.length > 0 ? ofScore : others
}

// Says that a take sounds like something else than it was heard as, and offers
// to hear it again as that.
export function HearAgain(props: {
  heardAs: Played
  like: Likeness | undefined
  // The instrument of the score it was played for, if it was.
  own: Instrument | undefined
  onHear: (as: Recorded) => void
}) {
  const { heardAs, like, own, onHear } = props
  if (heardAs === 'midi') return null
  const others = othersFor(heardAs, like, own)
  if (others.length === 0) return null
  return (
    <div className="hear-again" role="group" aria-label="Hear it again">
      <p>{DOUBTS[heardAs]} Hear it again as</p>
      {others.map((other) => (
        <button key={other} onClick={() => onHear(other)}>
          {PLAYED[other]}
        </button>
      ))}
    </div>
  )
}
