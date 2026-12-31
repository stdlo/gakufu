import { useState } from 'react'
import { useOpenTake } from './openTake.ts'
import { Problem } from './Problem.tsx'
import { ScoreStep } from './ScoreStep.tsx'
import type { Take } from './takes.ts'
import { Listening, OpenedTake, Steps, type Step } from './TakeSteps.tsx'
import { TakeStep } from './TakeStep.tsx'

const NAMES: Record<Step, string> = {
  take: 'Take',
  notes: 'Notes',
  beat: 'Beat',
  score: 'Score',
}

// Records a tune and makes written music of it: the take, its notes put right,
// its beat, and then the score.
export function Record() {
  const [step, setStep] = useState<Step>('take')
  const { opened, progress, said, say, open, close } = useOpenTake()

  // One that is open already stays as it is, with all that can be undone.
  async function show(kept: Take, why?: string) {
    if (kept.id === opened?.take.id || (await open(kept, why))) setStep('notes')
  }

  const isHearing = progress !== undefined
  return (
    <main className="record" data-help="record" data-step={step}>
      <Steps
        names={NAMES}
        step={step}
        hasTake={opened !== undefined && !isHearing}
        onStep={(to) => {
          say(undefined)
          setStep(to)
        }}
      />
      <Problem>{said}</Problem>
      {isHearing && <Listening progress={progress} />}
      {!isHearing && step === 'take' && (
        <TakeStep
          onTake={(take, why) => void show(take, why)}
          onDelete={(id) => {
            if (id === opened?.take.id) close()
          }}
        />
      )}
      {opened && (
        <OpenedTake
          key={opened.take.id}
          opened={opened}
          names={NAMES}
          step={isHearing ? 'take' : step}
          onStep={setStep}
          last={(work, player) => <ScoreStep work={work} player={player} />}
        />
      )}
    </main>
  )
}
