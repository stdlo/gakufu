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
  const { opened, progress, said, say, open, takeOver, revise } = useOpenTake()
  const step = stepShown(goneTo, opened)
  const isFree = take.worked.beats === undefined
  const names = isFree ? FREELY : TO_THE_CLICK
  const listen = useEffectEvent(() => {
    void open(take, why, partAt(score, at.part))
  })
  useEffect(() => listen(), [])

  const isHearing = progress !== undefined
  return (
    <main className="record" data-help="playIn" data-step={step}>
      <Steps
        names={names}
        step={step}
        ready={stepsReady(opened)}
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
      {opened && (
        <OpenedTake
          opened={opened}
          revise={revise}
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
