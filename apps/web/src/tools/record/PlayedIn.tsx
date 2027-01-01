import { partAt } from '@gakufu/core'
import { useEffect, useEffectEvent, useState } from 'react'
import { IntoScoreStep } from './IntoScoreStep.tsx'
import { useOpenTake } from './openTake.ts'
import type { PlayedIn as Played } from './playedIn.ts'
import { Problem } from './Problem.tsx'
import { stepShown, stepsReady, type Step } from './steps.ts'
import {
  Listening,
  OpenedTake,
  OpenHere,
  Steps,
  type StepNames,
} from './TakeSteps.tsx'

const TO_THE_CLICK: StepNames = { notes: 'Notes', score: 'Score' }
const FREELY: StepNames = { notes: 'Notes', beat: 'Beat', score: 'Score' }

// Puts right what was played into a score, and writes it there. The score says
// its time, its key, and its instrument, and the click where the beats are.
export function PlayedIn({ playedIn }: { playedIn: Played }) {
  const { take, why, score, at } = playedIn
  const [goneTo, setStep] = useState<Step>('notes')
  const opening = useOpenTake()
  const { opened, progress, said, say, open, takeOver } = opening
  const step = stepShown(goneTo, opened)
  const isFree = take.worked.beats === undefined
  const names = isFree ? FREELY : TO_THE_CLICK
  const isHearing = progress !== undefined
  const listen = useEffectEvent(() => {
    void open(take, why, partAt(score, at.part))
  })
  useEffect(() => listen(), [])

  return (
    <main className="record" data-help="playIn" data-step={step}>
      <Steps
        names={names}
        step={step}
        ready={stepsReady(isHearing ? undefined : opened)}
        onStep={(to) => {
          say(undefined)
          setStep(to)
        }}
      />
      <Problem>{said}</Problem>
      {isHearing && <Listening progress={progress} />}
      {takeOver && <OpenHere onPress={() => void takeOver()} />}
      {!isHearing && !opened && !takeOver && said && (
        <button onClick={() => void open(take, why, partAt(score, at.part))}>
          Try again
        </button>
      )}
      {opened && !isHearing && (
        <OpenedTake
          opened={opened}
          revise={opening.revise}
          hearAgain={(as) => void opening.hearAgain(as)}
          names={names}
          step={step}
          onStep={setStep}
          last={(work, player) => (
            <IntoScoreStep
              opened={opened}
              work={work}
              player={player}
              playedIn={playedIn}
              isFree={isFree}
            />
          )}
        />
      )}
    </main>
  )
}
