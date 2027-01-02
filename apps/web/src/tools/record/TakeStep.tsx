import { TEMPO_RANGE } from '@gakufu/tools'
import { useEffect, useRef } from 'react'
import { hasMidi } from '../../midiInput.ts'
import { Beats } from '../Beats.tsx'
import { nameOf } from '../noteName.ts'
import { Stepper } from '../Stepper.tsx'
import {
  BEATS_RANGE,
  chooseForTools,
  isKeyOf,
  PLAYED,
  PLAYED_TO,
  useToolSettings,
} from '../toolSettings.ts'
import { useToolKeys } from '../useToolKeys.ts'
import { clock, KeptTakes } from './KeptTakes.tsx'
import { PEAKS_SHOWN, useLiveWave } from './useLiveWave.ts'
import type { Recorder } from './useRecorder.ts'
import type { Played, Take } from './takes.ts'

const ADVICE = {
  none: undefined,
  click: 'Wear headphones, so the click isn’t recorded.',
  light: 'Watch the beat. Nothing clicks.',
}

// What is said under the wave while a take is made: what it waits for, or
// the note it hears. Of a guitar and a piano no note can be told yet.
function said({ phase, seconds, sounding }: Recorder, played: Played) {
  if (phase === 'reading') return 'Reading the file…'
  if (phase === 'asking') return 'Allow the microphone.'
  if (phase === 'off') return undefined
  if (seconds < 0) return 'Get ready…'
  if (played === 'guitar' || played === 'piano') {
    return `${PLAYED[played]}. The notes come once you stop.`
  }
  if (sounding === undefined) return undefined
  const { letter, octave } = nameOf(sounding)
  return (
    <>
      Hears{' '}
      <strong>
        {letter}
        {octave}
      </strong>
    </>
  )
}

// What a take is made with: what plays it, which stands in sight since it
// settles how the take is heard, and in a menu of the system's to what beat.
function TakeChoices() {
  const { played, playedTo, tempo, beats } = useToolSettings()
  const answers = Object.entries(PLAYED).filter(
    ([choice]) => choice !== 'midi' || hasMidi(),
  )
  return (
    <>
      <div
        className="segmented take-played"
        data-answers={answers.length}
        role="group"
        aria-label="What do you play?"
      >
        {answers.map(([choice, name]) => (
          <button
            key={choice}
            aria-pressed={choice === played}
            onClick={() => {
              if (isKeyOf(PLAYED, choice)) chooseForTools({ played: choice })
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <select
        aria-label="Beat to play to"
        value={playedTo}
        onChange={({ target: { value } }) => {
          if (isKeyOf(PLAYED_TO, value)) chooseForTools({ playedTo: value })
        }}
      >
        {Object.entries(PLAYED_TO).map(([choice, name]) => (
          <option key={choice} value={choice}>
            {name}
          </option>
        ))}
      </select>
      {playedTo !== 'none' && (
        <>
          <div className="tool-line whole">
            <Stepper
              label="Beats a minute"
              value={tempo}
              range={TEMPO_RANGE}
              less="Slower"
              more="Faster"
              after="a minute"
              onNumber={(number) =>
                chooseForTools({ tempo: Math.round(number) })
              }
            />
            <Stepper
              label="Beats in a measure"
              value={beats}
              range={BEATS_RANGE}
              less="One beat fewer"
              more="One beat more"
              after={beats === 1 ? 'beat' : 'beats'}
              onNumber={(number) =>
                chooseForTools({ beats: Math.round(number) })
              }
            />
          </div>
          <p className="detail">{ADVICE[playedTo]}</p>
        </>
      )}
    </>
  )
}

// How a take is made: a clock, the wave as it grows, and one round button.
// What plays it, and to what beat, is chosen under them.
export function TakeStep(props: {
  recorder: Recorder
  // One of those that are kept is to be opened.
  onOpen: (take: Take) => void
  onDelete: (id: string) => void
}) {
  const { recorder } = props
  const { played, playedTo, tempo, beats, clickSound } = useToolSettings()
  const { phase, problem, lit, seconds } = recorder
  const wave = useLiveWave(recorder.recording, phase === 'on')
  const file = useRef<HTMLInputElement>(null)
  const go = useRef<HTMLButtonElement>(null)
  const isGoing = phase !== 'off'
  // The clock is a timer only while it counts a take's seconds.
  const isTimed = (phase === 'on' || phase === 'ending') && seconds >= 0

  const toggle = () => {
    if (phase === 'reading' || phase === 'ending') return
    if (isGoing) recorder.stop()
    else recorder.start(played, { to: playedTo, tempo, beats, clickSound })
  }
  useToolKeys({ ' ': toggle })

  useEffect(() => {
    if (phase === 'on') go.current?.scrollIntoView({ block: 'nearest' })
  }, [phase])

  return (
    <>
      <div className="tool-face take-face">
        {isGoing && playedTo !== 'none' && <Beats beats={beats} lit={lit} />}
        <p className="take-clock" role={isTimed ? 'timer' : undefined}>
          {clock(isTimed ? seconds : 0)}
        </p>
        <canvas
          className="live-wave"
          ref={wave}
          width={PEAKS_SHOWN}
          height={96}
          aria-hidden="true"
        />
        <p className="take-heard" role="status">
          {said(recorder, played)}
        </p>
        {!isGoing && (
          <div className="take-kept">
            <KeptTakes onOpen={props.onOpen} onDelete={props.onDelete} />
          </div>
        )}
      </div>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="tool-work">
        {!isGoing && <TakeChoices />}
        <div className="take-foot">
          <input
            ref={file}
            type="file"
            accept="audio/*"
            aria-label="Import sound"
            hidden
            onChange={({ currentTarget }) => {
              const [chosen] = currentTarget.files ?? []
              currentTarget.value = ''
              if (!chosen) return
              recorder.open(chosen, played === 'midi' ? 'piano' : played)
            }}
          />
          {!isGoing && (
            <button onClick={() => file.current?.click()}>Import sound</button>
          )}
          <button
            ref={go}
            className="take-record"
            aria-label={isGoing ? 'Stop' : 'Record'}
            aria-keyshortcuts="Space"
            data-going={isGoing || undefined}
            disabled={phase === 'reading' || phase === 'ending'}
            onClick={toggle}
          />
        </div>
      </div>
    </>
  )
}
