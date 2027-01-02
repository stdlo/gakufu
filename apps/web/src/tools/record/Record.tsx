import { useEffect, useEffectEvent, useState } from 'react'
import { useFilesRefused } from '../../filesRefused.ts'
import { chooseForTools } from '../toolSettings.ts'
import { useOpenTake } from './openTake.ts'
import { Problem } from './Problem.tsx'
import { ScoreStep } from './ScoreStep.tsx'
import { stepShown, stepsReady, type Step } from './steps.ts'
import type { Take } from './takes.ts'
import { Listening, OpenedTake, OpenHere, Steps } from './TakeSteps.tsx'
import { TakeStep } from './TakeStep.tsx'
import { useRecorder } from './useRecorder.ts'

const NAMES: Record<Step, string> = {
  take: 'Take',
  notes: 'Notes',
  beat: 'Beat',
  score: 'Score',
}

// Records a tune and makes written music of it: the take, its notes put right,
// its beat, and then the score. While one is recorded, which `onBusy` is told of,
// it is only stopped or left.
export function Record({ onBusy }: { onBusy: (isBusy: boolean) => void }) {
  const [goneTo, setStep] = useState<Step>('take')
  const opening = useOpenTake()
  const { opened, progress, said, say, open, takeOver, close } = opening
  const recorder = useRecorder((take, why) => void show(take, why))
  const step = stepShown(goneTo, opened)

  // One that is open already stays as it is, with all that can be undone.
  async function show(kept: Take, why?: string) {
    if (kept.id === opened?.take.id || (await open(kept, why))) setStep('notes')
  }

  const isHearing = progress !== undefined
  const isRecording = recorder.phase !== 'off'
  const isReading = isHearing || recorder.phase === 'reading'
  useFilesRefused(isReading ? 'hearing' : isRecording ? 'recording' : undefined)
  const tell = useEffectEvent(onBusy)
  useEffect(() => {
    if (!isRecording) return
    tell(true)
    return () => tell(false)
  }, [isRecording])

  return (
    <main className="record" data-help="tools" data-step={step}>
      <Steps
        names={NAMES}
        step={step}
        ready={isRecording ? [] : stepsReady(isHearing ? undefined : opened)}
        onStep={(to) => {
          say(undefined)
          setStep(to)
        }}
      />
      <Problem>{said}</Problem>
      {takeOver && (
        <OpenHere
          onPress={async () => {
            if (await takeOver()) setStep('notes')
          }}
        />
      )}
      {isHearing && <Listening progress={progress} />}
      {!isHearing && step === 'take' && (
        <TakeStep
          recorder={recorder}
          onOpen={(take) => void show(take)}
          onDelete={(id) => {
            if (id === opened?.take.id) close()
          }}
        />
      )}
      {opened && !isHearing && (
        <OpenedTake
          key={opened.take.id}
          opened={opened}
          revise={opening.revise}
          hearAgain={(as) => {
            // The next take is most likely played on the same.
            chooseForTools({ played: as })
            void opening.hearAgain(as)
          }}
          names={NAMES}
          step={step}
          onStep={setStep}
          last={(work, player) => <ScoreStep work={work} player={player} />}
        />
      )}
    </main>
  )
}
