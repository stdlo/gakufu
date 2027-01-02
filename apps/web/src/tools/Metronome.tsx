import { Taps, TEMPO_RANGE, tempoWord, type Between } from '@gakufu/tools'
import { useRef } from 'react'
import { slidBy } from '../sliding.ts'
import { Beats } from './Beats.tsx'
import { BetweenPicture } from './BetweenPicture.tsx'
import { NumberInput } from './NumberInput.tsx'
import { Stepper } from './Stepper.tsx'
import { ToolBox } from './ToolBox.tsx'
import {
  BEATS_RANGE,
  BETWEEN,
  chooseForTools,
  CLICK_SOUNDS,
  isKeyOf,
  useToolSettings,
  within,
} from './toolSettings.ts'
import { useMetronome } from './useMetronome.ts'
import { useToolKeys } from './useToolKeys.ts'

const PARTS: Between[] = [1, 2, 3, 4]

function setTempo(tempo: number): void {
  chooseForTools({ tempo: within(TEMPO_RANGE, Math.round(tempo)) })
}

export function Metronome() {
  const { tempo, beats, between, clickSound } = useToolSettings()
  const { isOn, problem, lit, toggle } = useMetronome()
  const taps = useRef<Taps>(undefined)

  function tap() {
    taps.current ??= new Taps()
    const tapped = taps.current.tap(performance.now() / 1000)
    if (tapped !== undefined) setTempo(tapped)
  }

  useToolKeys({ ' ': toggle, t: tap })

  return (
    <ToolBox name="metronome">
      <div className="tool-face">
        <Beats beats={beats} lit={lit} />
      </div>
      <div className="tool-work">
        <div className="tempo">
          <button aria-label="Slower" onClick={() => setTempo(tempo - 1)}>
            −
          </button>
          <div>
            <NumberInput
              label="Beats a minute"
              value={tempo}
              range={TEMPO_RANGE}
              onNumber={setTempo}
            />
            <p className="detail">beats a minute · {tempoWord(tempo)}</p>
          </div>
          <button aria-label="Faster" onClick={() => setTempo(tempo + 1)}>
            +
          </button>
        </div>
        <div className="slider" {...slidBy(setTempo)}>
          <input
            type="range"
            aria-label="Tempo"
            min={TEMPO_RANGE.min}
            max={TEMPO_RANGE.max}
            value={tempo}
            onChange={(event) => setTempo(Number(event.target.value))}
          />
        </div>
        <div className="tool-line whole">
          <Stepper
            label="Beats in a measure"
            value={beats}
            range={BEATS_RANGE}
            less="One beat fewer"
            more="One beat more"
            after={beats === 1 ? 'beat' : 'beats'}
            onNumber={(to) => chooseForTools({ beats: Math.round(to) })}
          />
          <div
            className="segmented"
            role="group"
            aria-label="Between the beats"
          >
            {PARTS.map((parts) => (
              <button
                key={parts}
                aria-label={BETWEEN[parts]}
                aria-pressed={between === parts}
                onClick={() => chooseForTools({ between: parts })}
              >
                <BetweenPicture parts={parts} />
              </button>
            ))}
          </div>
        </div>
        <div className="segmented" role="group" aria-label="Sound">
          {Object.entries(CLICK_SOUNDS).map(([sound, name]) => (
            <button
              key={sound}
              aria-pressed={sound === clickSound}
              onClick={() => {
                if (isKeyOf(CLICK_SOUNDS, sound)) {
                  chooseForTools({ clickSound: sound })
                }
              }}
            >
              {name}
            </button>
          ))}
        </div>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <div className="tool-line">
          <button
            className="large"
            aria-keyshortcuts="T"
            aria-description="Tap the tempo (T)"
            onClick={tap}
          >
            Tap
          </button>
          <button
            className="large primary tool-go"
            aria-keyshortcuts="Space"
            onClick={toggle}
          >
            {isOn ? 'Stop' : 'Start'}
          </button>
        </div>
      </div>
    </ToolBox>
  )
}
