import { named, peaksOf } from '@gakufu/tools'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../../icons.tsx'
import { askToKeep } from '../../keeping.ts'
import { reasonFor } from '../../playInRefusal.ts'
import { BeatStep } from './BeatStep.tsx'
import { hearNotes } from './hearing.ts'
import { NotesStep } from './NotesStep.tsx'
import { ScoreStep } from './ScoreStep.tsx'
import type { OpenTake } from './steps.ts'
import { keepTake, soundOfTake, type Take } from './takes.ts'
import { TakeStep } from './TakeStep.tsx'
import { useTakePlayer, type Heard } from './useTakePlayer.ts'
import { useWork } from './useWork.ts'
import { Viewport } from './viewport.ts'

type Step = 'take' | 'notes' | 'beat' | 'score'

// In the order they are gone through.
const STEPS: Record<Step, string> = {
  take: 'Take',
  notes: 'Notes',
  beat: 'Beat',
  score: 'Score',
}

const HEARD: Record<Heard, string> = {
  recording: 'Recording',
  notes: 'Notes',
  both: 'Both',
}

const NOTHING_HEARD = 'No notes heard. Add them, or record again.'

function Steps(props: {
  step: Step
  // Whether there is a take to go on with.
  hasTake: boolean
  onStep: (step: Step) => void
}) {
  return (
    <nav className="segmented take-steps" aria-label="Steps">
      {Object.entries(STEPS).map(([step, name], index) => (
        <button
          key={step}
          aria-current={step === props.step ? 'step' : undefined}
          aria-pressed={step === props.step}
          disabled={step !== 'take' && !props.hasTake}
          onClick={() => {
            if (isStep(step)) props.onStep(step)
          }}
        >
          <span className="detail">{index + 1}</span>
          {name}
        </button>
      ))}
    </nav>
  )
}

function isStep(name: string): name is Step {
  return Object.hasOwn(STEPS, name)
}

// One take that is open. It stays so at the first step too, with all that can
// be undone.
function OpenedTake(props: {
  opened: OpenTake
  step: Step
  onStep: (step: Step) => void
}) {
  const { opened, step, onStep } = props
  const work = useWork(opened.take)
  const { notes, instrument } = work.worked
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
  const said = player.problem ?? work.problem
  const shared = { opened, work, player, view }
  return (
    <>
      {step === 'notes' && <NotesStep {...shared} />}
      {step === 'beat' && <BeatStep {...shared} />}
      {step === 'score' && <ScoreStep work={work} player={player} />}
      {said && (
        <p className="problem" role="alert">
          {said}
        </p>
      )}
      {step !== 'score' && (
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
            onClick={() => onStep(step === 'notes' ? 'beat' : 'score')}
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

// Records a tune and makes written music of it: the take, its notes put right,
// its beat, and then the score.
export function Record() {
  const [step, setStep] = useState<Step>('take')
  const [opened, setOpened] = useState<OpenTake>()
  // How much of a recording was heard, from 0 to 1, while it is.
  const [progress, setProgress] = useState<number>()
  const [said, setSaid] = useState<string>()
  const hearing = useRef<AbortController>(undefined)

  // Opens a take, and hears its notes first if that is still to be done.
  async function open(kept: Take, why?: string) {
    if (kept.id === opened?.take.id) {
      setStep('notes')
      return
    }
    hearing.current?.abort()
    const over = new AbortController()
    hearing.current = over
    const { signal } = over
    setSaid(why)
    setProgress(0)
    try {
      const samples = await soundOfTake(kept.id)
      const sound =
        samples.length > 0 ? { samples, rate: kept.rate } : undefined
      let take = kept
      if (!kept.isHeard && sound && kept.played !== 'midi') {
        const heard = await hearNotes(sound, kept.played, setProgress, signal)
        const notes = named(heard)
        take = { ...kept, isHeard: true, worked: { ...kept.worked, notes } }
        await keepTake(take)
        if (notes.length === 0) setSaid(NOTHING_HEARD)
      }
      if (signal.aborted) return
      const peaks = sound
        ? peaksOf(sound.samples, sound.rate)
        : new Float32Array()
      setOpened({ take, sound, peaks })
      setStep('notes')
      setProgress(undefined)
      void askToKeep()
    } catch (error) {
      if (signal.aborted) return
      setProgress(undefined)
      setSaid(reasonFor(error))
    }
  }
  useEffect(() => () => hearing.current?.abort(), [])

  const isHearing = progress !== undefined
  return (
    <main className="record" data-help="record" data-step={step}>
      <Steps
        step={step}
        hasTake={opened !== undefined && !isHearing}
        onStep={(to) => {
          setSaid(undefined)
          setStep(to)
        }}
      />
      {said && (
        <p className="problem" role="alert">
          {said}
        </p>
      )}
      {isHearing && (
        <div className="recording">
          <p className="recorded" role="status">
            Listening…
          </p>
          <progress
            aria-label="Listening"
            {...(progress > 0 ? { value: progress } : {})}
          />
        </div>
      )}
      {!isHearing && step === 'take' && (
        <TakeStep
          onTake={(take, why) => void open(take, why)}
          onDelete={(id) => {
            if (id === opened?.take.id) setOpened(undefined)
          }}
        />
      )}
      {opened && (
        <OpenedTake
          key={opened.take.id}
          opened={opened}
          step={isHearing ? 'take' : step}
          onStep={setStep}
        />
      )}
    </main>
  )
}
