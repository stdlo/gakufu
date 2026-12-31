import { Taps, TEMPO_RANGE, type Between } from '@gakufu/tools'
import { useId, useRef } from 'react'
import { BetweenPicture } from './BetweenPicture.tsx'
import { NumberField } from './NumberField.tsx'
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
const IN_ONE_ROW = 6

function setTempo(tempo: number): void {
  chooseForTools({ tempo: within(TEMPO_RANGE, Math.round(tempo)) })
}

function Beats(props: { beats: number; lit: number | undefined }) {
  const { beats, lit } = props
  const set = (to: number) => chooseForTools({ beats: within(BEATS_RANGE, to) })
  // More than fit in one row stand in two.
  const columns = beats > IN_ONE_ROW ? Math.ceil(beats / 2) : beats
  return (
    <div className="beats">
      <ol
        aria-hidden="true"
        style={{
          gridTemplateColumns: `repeat(${columns}, minmax(0, 4rem))`,
        }}
      >
        {Array.from({ length: beats }, (_, beat) => (
          <li key={beat} data-lit={beat === lit || undefined} />
        ))}
      </ol>
      <div role="group" aria-label="Beats in a measure">
        <button
          className="large"
          aria-label="One beat fewer"
          onClick={() => set(beats - 1)}
        >
          −
        </button>
        <output>
          {beats} {beats === 1 ? 'beat' : 'beats'}
        </output>
        <button
          className="large"
          aria-label="One beat more"
          onClick={() => set(beats + 1)}
        >
          +
        </button>
      </div>
    </div>
  )
}

export function Metronome() {
  const { tempo, beats, between } = useToolSettings()
  const { isOn, problem, lit, toggle } = useMetronome()
  const taps = useRef<Taps>(undefined)

  function tap() {
    taps.current ??= new Taps()
    const tapped = taps.current.tap(performance.now() / 1000)
    if (tapped !== undefined) setTempo(tapped)
  }

  useToolKeys({ ' ': toggle, t: tap })

  return (
    <main className="metronome" data-help="metronome">
      <Beats beats={beats} lit={lit} />
      <div className="tempo">
        <button
          className="large"
          aria-label="Slower"
          onClick={() => setTempo(tempo - 1)}
        >
          −
        </button>
        <NumberField
          label="Beats a minute"
          value={tempo}
          range={TEMPO_RANGE}
          onNumber={setTempo}
        />
        <button
          className="large"
          aria-label="Faster"
          onClick={() => setTempo(tempo + 1)}
        >
          +
        </button>
        <input
          type="range"
          aria-label="Tempo"
          min={TEMPO_RANGE.min}
          max={TEMPO_RANGE.max}
          value={tempo}
          onChange={(event) => setTempo(Number(event.target.value))}
        />
      </div>
      <div className="segmented" role="group" aria-label="Between the beats">
        {PARTS.map((parts) => (
          <button
            key={parts}
            aria-label={BETWEEN[parts]}
            aria-pressed={between === parts}
            title={BETWEEN[parts]}
            onClick={() => chooseForTools({ between: parts })}
          >
            <BetweenPicture parts={parts} />
          </button>
        ))}
      </div>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="metronome-go">
        <button
          className="large"
          aria-keyshortcuts="T"
          title="Tap the tempo (T)"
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
    </main>
  )
}

// What is set for the metronome once, and not at each use.
export function MetronomeSettings() {
  const { clickSound } = useToolSettings()
  const id = useId()
  return (
    <div className="field beside">
      <span id={id}>Sound</span>
      <div className="segmented" role="group" aria-labelledby={id}>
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
    </div>
  )
}
