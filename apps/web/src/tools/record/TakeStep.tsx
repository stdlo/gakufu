import { TEMPO_RANGE } from '@gakufu/tools'
import { useEffect, useId, useRef } from 'react'
import { hasMidi } from '../../midiInput.ts'
import { Lights } from '../Lights.tsx'
import { NumberField } from '../NumberField.tsx'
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
import type { Take } from './takes.ts'

const ADVICE = {
  none: undefined,
  click: 'Wear headphones, so the click isn’t recorded.',
  light: 'Watch the lights. Nothing clicks.',
}

// How a take is made: what plays it, and to what beat.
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
  const id = useId()
  const isGoing = phase !== 'off'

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
      {isGoing ? (
        <div className="recording">
          {playedTo !== 'none' && <Lights beats={beats} lit={lit} />}
          <canvas
            className="live-wave"
            ref={wave}
            width={PEAKS_SHOWN}
            height={96}
            aria-hidden="true"
          />
          <p className="recorded" role="timer">
            {phase === 'reading' && 'Reading the file…'}
            {phase === 'asking' && 'Allow the microphone.'}
            {(phase === 'on' || phase === 'ending') &&
              (seconds < 0 ? 'Get ready…' : clock(seconds))}
          </p>
        </div>
      ) : (
        <div className="take-choices">
          <div className="field">
            <span id={`${id}-played`}>What do you play?</span>
            <div
              className="choices"
              role="group"
              aria-labelledby={`${id}-played`}
            >
              {Object.entries(PLAYED)
                .filter(([choice]) => choice !== 'midi' || hasMidi())
                .map(([choice, name]) => (
                  <button
                    key={choice}
                    aria-pressed={choice === played}
                    onClick={() => {
                      if (isKeyOf(PLAYED, choice)) {
                        chooseForTools({ played: choice })
                      }
                    }}
                  >
                    {name}
                  </button>
                ))}
            </div>
          </div>
          <div className="field">
            <span id={`${id}-to`}>Beat to play to</span>
            <div
              className="segmented"
              role="group"
              aria-labelledby={`${id}-to`}
            >
              {Object.entries(PLAYED_TO).map(([choice, name]) => (
                <button
                  key={choice}
                  aria-pressed={choice === playedTo}
                  onClick={() => {
                    if (isKeyOf(PLAYED_TO, choice)) {
                      chooseForTools({ playedTo: choice })
                    }
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
          {playedTo !== 'none' && (
            <div className="take-pace">
              <NumberField
                label="Beats a minute"
                value={tempo}
                range={TEMPO_RANGE}
                onNumber={(number) =>
                  chooseForTools({ tempo: Math.round(number) })
                }
              />
              <NumberField
                label="Beats in a measure"
                value={beats}
                range={BEATS_RANGE}
                onNumber={(number) =>
                  chooseForTools({ beats: Math.round(number) })
                }
              />
              <p>{ADVICE[playedTo]}</p>
            </div>
          )}
          <KeptTakes onOpen={props.onOpen} onDelete={props.onDelete} />
        </div>
      )}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="take-go">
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
          className="large primary tool-go"
          aria-keyshortcuts="Space"
          disabled={phase === 'reading' || phase === 'ending'}
          onClick={toggle}
        >
          {isGoing ? 'Stop' : 'Record'}
        </button>
      </div>
    </>
  )
}
