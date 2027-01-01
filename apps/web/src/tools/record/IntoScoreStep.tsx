import { measureNumbers, partAt } from '@gakufu/core'
import { useDeferredValue, useId, useMemo, useState } from 'react'
import { measureWords } from '../../measureWords.ts'
import { replacesNotice } from '../../restChanges.ts'
import { chooseSetting } from '../../settings.ts'
import { useToolKeys } from '../useToolKeys.ts'
import { excerpt, intoScore, type IntoScore } from './intoScore.ts'
import { MusicPreview } from './MusicPreview.tsx'
import type { PlayedIn } from './playedIn.ts'
import { Problem } from './Problem.tsx'
import { ShortestNote } from './ShortestNote.tsx'
import type { StepProps } from './steps.ts'
import { isOneLine } from './takes.ts'
import { fitted, WhatChanged } from './WhatChanged.tsx'

const HANDS: Record<PlayedIn['hands'], string> = {
  staff: 'This staff',
  hands: 'Both, split at middle C',
}

const DOES_NOT_FIT = 'The take doesn’t fit over what is written there.'

// Measures by their numbers, those in a row together.
function measuresInWords(numbers: number[], measures: number[]): string {
  const rows: { first: number; last: number }[] = []
  for (const measure of measures) {
    const row = rows.at(-1)
    if (row?.last === measure - 1) row.last = measure
    else rows.push({ first: measure, last: measure })
  }
  return rows
    .map(({ first, last }) => measureWords(numbers, first, last).toLowerCase())
    .join(', ')
}

function whatItDoes(written: IntoScore): string[] {
  const { score, changed, over, removed, added } = written
  const numbers = measureNumbers(score.measures)
  return [
    `Goes in ${measuresInWords(numbers, changed)}.`,
    over.length > 0 &&
      `Replaces the music in ${measuresInWords(numbers, over)}.`,
    replacesNotice(removed),
    added > 0 && `Adds ${added} ${added === 1 ? 'measure' : 'measures'}.`,
    ...fitted(written),
  ].filter((line) => typeof line === 'string')
}

// The take in the score it was played into, beside what it writes over.
export function IntoScoreStep(
  props: Omit<StepProps, 'view'> & { playedIn: PlayedIn; isFree: boolean },
) {
  const { opened, work, player, playedIn, isFree } = props
  const { score, at } = playedIn
  const played = work.worked.heardAs ?? opened.take.played
  const id = useId()
  const [hands, setHands] = useState(playedIn.hands)
  const [problem, setProblem] = useState<string>()
  const drawn = useDeferredValue(work.worked)
  const written = useMemo(
    () => intoScore({ score, at, hands, worked: drawn, played, isFree }),
    [score, at, hands, drawn, played, isFree],
  )
  const { changed = [], over = [] } = written ?? {}
  const [first = at.measure] = changed
  const last = changed.at(-1) ?? first
  const before = useMemo(
    () =>
      excerpt(score, at.part, first, Math.min(last, score.measures.length - 1)),
    [score, at, first, last],
  )
  const after = useMemo(
    () => written && excerpt(written.score, at.part, first, last),
    [written, at, first, last],
  )
  const hasHands =
    !isOneLine(played) && partAt(score, at.part).staves.length > 1

  function put() {
    if (!written) return
    const refusal = playedIn.put(written.score)
    if (refusal !== undefined) return setProblem(refusal)
    player.stop()
    history.back()
  }

  useToolKeys({
    ' ': player.toggle,
    u: work.undo,
    'Shift+u': work.redo,
    'Ctrl+z': work.undo,
    'Ctrl+Shift+z': work.redo,
    'Ctrl+y': work.redo,
  })

  return (
    <>
      <div className="take-written">
        <ShortestNote work={work} />
        {hasHands && (
          <div className="field">
            <span id={id}>Notes go to</span>
            <div className="segmented" role="group" aria-labelledby={id}>
              {(['staff', 'hands'] as const).map((choice) => (
                <button
                  key={choice}
                  aria-pressed={choice === hands}
                  onClick={() => {
                    setHands(choice)
                    chooseSetting('hands', choice)
                  }}
                >
                  {HANDS[choice]}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {over.length > 0 && <MusicPreview name="Now" score={before} />}
      {after && changed.length > 0 && (
        <MusicPreview name="With the take" score={after} />
      )}
      {written && changed.length > 0 && (
        <WhatChanged lines={whatItDoes(written)} />
      )}
      <Problem>{written ? problem : DOES_NOT_FIT}</Problem>
      <div className="take-go">
        <button
          className="large primary tool-go"
          disabled={changed.length === 0}
          onClick={put}
        >
          Put in score
        </button>
      </div>
    </>
  )
}
