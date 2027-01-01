// What every way of putting a take right shares: the steps at the top, what is
// said while it is listened to, and the steps themselves.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons.tsx'
import { BeatStep } from './BeatStep.tsx'
import { HearAgain } from './HearAgain.tsx'
import { NotesStep } from './NotesStep.tsx'
import type { Revise } from './openTake.ts'
import { Problem } from './Problem.tsx'
import { stepsReady, type OpenTake, type Step } from './steps.ts'
import type { Recorded } from './takes.ts'
import { useTakePlayer, type Heard, type TakePlayer } from './useTakePlayer.ts'
import { useWork, type Work } from './useWork.ts'
import { Viewport } from './viewport.ts'

// The steps there are, by their names, in the order they are gone through.
export type StepNames = Partial<Record<Step, string>>

const HEARD: Record<Heard, string> = {
  recording: 'Recording',
  notes: 'Notes',
  both: 'Both',
}

function isStep(name: string): name is Step {
  return ['take', 'notes', 'beat', 'score'].includes(name)
}

function stepsIn(names: StepNames): Step[] {
  return Object.keys(names).filter(isStep)
}

export function Steps(props: {
  names: StepNames
  step: Step
  // Those that can be gone to.
  ready: Step[]
  onStep: (step: Step) => void
}) {
  const { names, ready, onStep } = props
  return (
    <nav className="take-steps" aria-label="Steps">
      {stepsIn(names).map((step, index) => (
        <button
          key={step}
          aria-current={step === props.step ? 'step' : undefined}
          disabled={!ready.includes(step)}
          onClick={() => onStep(step)}
        >
          <span className="detail">{index + 1}</span>
          {names[step]}
        </button>
      ))}
    </nav>
  )
}

export function Listening({ progress }: { progress: number }) {
  return (
    <div className="tool-face take-face">
      <p className="take-heard" role="status">
        Listening…
      </p>
      <progress
        aria-label="Listening"
        {...(progress > 0 ? { value: progress } : {})}
      />
    </div>
  )
}

// Opens the take that another tab has.
export function OpenHere({ onPress }: { onPress: () => void }) {
  return (
    <button className="primary" onClick={onPress}>
      Open it here
    </button>
  )
}

// One take that is open. It stays so at the first step too, with all that can
// be undone.
export function OpenedTake(props: {
  opened: OpenTake
  revise: Revise
  hearAgain: (as: Recorded) => void
  names: StepNames
  step: Step
  onStep: (step: Step) => void
  // The last step, which is what the take is for.
  last: (work: Work, player: TakePlayer) => ReactNode
}) {
  const { opened, names, step, onStep } = props
  const work = useWork(opened, props.revise)
  const { notes, instrument, heardAs = opened.take.played } = work.worked
  const [heard, setHeard] = useState<Heard>(opened.sound ? 'both' : 'notes')
  const last = notes.reduce((latest, { end }) => Math.max(latest, end), 0)
  const seconds = Math.max(opened.take.seconds, last)
  const player = useTakePlayer({
    sound: opened.sound,
    notes,
    instrument,
    seconds,
    heard,
  })
  const [view] = useState(() => new Viewport())
  const isNew = useRef(true)
  useEffect(() => {
    view.hold(notes, seconds, isNew.current)
    isNew.current = false
  }, [view, notes, seconds])

  const { stop } = player
  useEffect(() => {
    if (step === 'take') stop()
  }, [step, stop])

  if (step === 'take') return null
  const shared = { opened, work, player, view }
  const steps = stepsIn(names)
  const next = steps[steps.indexOf(step) + 1]
  return (
    <>
      {step === 'notes' && (
        <>
          <HearAgain
            heardAs={heardAs}
            like={opened.take.like}
            own={opened.part?.instrument}
            onHear={props.hearAgain}
          />
          <NotesStep {...shared} />
        </>
      )}
      {step === 'beat' && <BeatStep {...shared} />}
      {step === 'score' && props.last(work, player)}
      <Problem>{player.problem ?? work.problem}</Problem>
      {next && (
        <div className="take-go">
          {opened.sound && (
            <div className="segmented" role="group" aria-label="What to hear">
              {Object.entries(HEARD).map(([choice, name]) => (
                <button
                  key={choice}
                  aria-pressed={choice === heard}
                  onClick={() => {
                    if (isHeard(choice)) setHeard(choice)
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          <button aria-keyshortcuts="Space" onClick={player.toggle}>
            <Icon name={player.isPlaying ? 'pause' : 'play'} />
            {player.isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            className="large primary"
            disabled={!stepsReady(opened).includes(next)}
            onClick={() => onStep(next)}
          >
            Next
          </button>
        </div>
      )}
    </>
  )
}

function isHeard(name: string): name is Heard {
  return Object.hasOwn(HEARD, name)
}
