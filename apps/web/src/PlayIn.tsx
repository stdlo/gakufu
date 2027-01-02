import {
  measureMetaAt,
  partAt,
  quartersIn,
  tempoAt,
  tempoBeatOf,
  type Score,
} from '@gakufu/core'
import { useState } from 'react'
import { Fold } from './Fold.tsx'
import { useFilesRefused } from './filesRefused.ts'
import { hasMidi } from './midiInput.ts'
import {
  findInstruments,
  forgetDelay,
  MICROPHONE,
  recordingNow,
  startPlayIn,
  stopPlayIn,
  VOICE,
  type PlayInChoices,
} from './playIn.ts'
import { TAKING } from './playInRefusal.ts'
import { usePlayIn, type PlayInState } from './playInState.ts'
import { MORE_SELECTED } from './more/SelectedSheet.tsx'
import { MORE } from './more/Sheet.tsx'
import { Popover } from './Popover.tsx'
import { useSettings } from './settings.ts'
import { useEditor } from './store.ts'
import { takeStart } from './take.ts'
import { inWords, usePointer, type Told } from './pointer.ts'
import { PEAKS_SHOWN, useLiveWave } from './tools/record/useLiveWave.ts'
import { PLAYED } from './tools/toolSettings.ts'

// While a take is played, from the press on Start to its end.
const IN_TAKE: PlayInState['phase'][] = [
  'starting',
  'measuring',
  'counting',
  'playing',
]

const STATUS: Record<string, Told | string> = {
  starting: 'Starting…',
  measuring: 'Measuring the microphone’s delay: four clicks.',
  counting: 'Counting in…',
  playing: TAKING,
  steps: {
    keys: 'Each key writes a note. Stop or Esc ends.',
    touch: 'Each key writes a note. “Stop” ends.',
  },
}

const MEASURED_AT = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

// In quarter notes a minute, as a take's tempo is.
const SLOWEST = 30
const FASTEST = 240

function Segments<Choice extends string | number>(props: {
  legend: string
  name: string
  choices: readonly Choice[]
  names: readonly string[]
  chosen: Choice
  choose: (choice: Choice) => void
}) {
  return (
    <fieldset>
      <legend>{props.legend}</legend>
      <div className="segmented">
        {props.choices.map((choice, index) => (
          <label key={choice}>
            <input
              type="radio"
              name={props.name}
              checked={props.chosen === choice}
              onChange={() => props.choose(choice)}
            />
            <span>{props.names[index]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

// The tempo a measure of the open score starts at. Working it out takes
// every measure of the score, and it is asked for several times at every
// change to the editor, a move of the selection included, so the last
// answer is kept while the score and the measure are the same.
let lastTempo: { score: Score; measure: number; tempo: number } | undefined

function scoreTempoAt(score: Score, measure: number): number {
  if (lastTempo?.score !== score || lastTempo.measure !== measure) {
    lastTempo = { score, measure, tempo: tempoAt(score, measure) }
  }
  return lastTempo.tempo
}

const BEATS: Record<PlayInChoices['beat'], string> = {
  click: 'Click',
  count: 'Only to count in',
  none: 'None',
}

// Playing music in, from a MIDI instrument or a microphone. It opens
// from the editing bar as a popover that stays while a take is played,
// showing only its Stop then. The browser is asked for the instrument or
// the microphone when Start is pressed, never before.
export function PlayIn() {
  const { phase, message, instruments, delayMeasured } = usePlayIn()
  const scoreTempo = useEditor((editor) =>
    scoreTempoAt(editor.score, takeStart(editor).measure),
  )
  // A tempo is shown and typed in the beat of the measure.
  const quarters = useEditor((editor) =>
    quartersIn(
      tempoBeatOf(measureMetaAt(editor.score, takeStart(editor).measure)),
    ),
  )
  const instrument = useEditor(
    (editor) => partAt(editor.score, takeStart(editor).part).instrument,
  )
  const hasTwoStaves = useEditor(
    (editor) => partAt(editor.score, takeStart(editor).part).staves.length > 1,
  )
  const [chosenSource, setSource] = useState('')
  const [way, setWay] = useState<PlayInChoices['way']>('time')
  const [beat, setBeat] = useState<PlayInChoices['beat']>('click')
  // The tempo as it is typed, and none while it is the score's.
  const [tempo, setTempo] = useState<string>()
  const [countIn, setCountIn] = useState(1)
  // A take goes where the last one was told to, but with measures selected on
  // both staves it goes to both until it is told otherwise.
  const { hands: lastHands } = useSettings()
  const onBothStaves = useEditor(
    ({ mode }) => mode.name === 'measures' && mode.staves === 'part',
  )
  const isIdle = phase === 'idle'
  useFilesRefused(IN_TAKE.includes(phase) ? 'recording' : undefined)
  // An instrument that is no longer connected can't be chosen.
  const isThere =
    chosenSource === MICROPHONE ||
    chosenSource === VOICE ||
    instruments.some(({ id }) => id === chosenSource)
  // A finger is not offered what its browser can't hear, as on an iPad.
  const isByTouch = usePointer() === 'touch'
  const isEditing = useEditor(({ mode }) => mode.name !== 'view')
  const offersMidi = hasMidi() || !isByTouch
  const source = isThere ? chosenSource : offersMidi ? '' : MICROPHONE
  const isMicrophone = source === MICROPHONE || source === VOICE
  const inTime = isMicrophone || way === 'time'
  const hasBeat = inTime && beat !== 'none'
  const isHeard = isMicrophone && (phase === 'counting' || phase === 'playing')
  const wave = useLiveWave(recordingNow, isHeard)

  function start() {
    const chosen = (hasBeat && Number(tempo) * quarters) || scoreTempo
    const hands = onBothStaves ? 'hands' : lastHands
    void startPlayIn({
      source,
      way,
      beat,
      tempo: Math.min(FASTEST, Math.max(SLOWEST, chosen)),
      countIn,
      hands: hasTwoStaves ? hands : 'staff',
    })
  }

  return (
    <Popover
      id="play-in"
      title="Play in"
      staysOpen
      isHeld={!isIdle}
      // The row of tools is clear of it while the score is worked on.
      standsUnder={isEditing && !isByTouch ? MORE_SELECTED : MORE}
      about="playIn"
      onOpen={() => void findInstruments()}
      onClose={stopPlayIn}
    >
      <div className="form" hidden={!isIdle}>
        <label className="field">
          <span>From</span>
          <select
            value={source}
            onChange={(event) => setSource(event.target.value)}
          >
            {offersMidi && <option value="">Every MIDI instrument</option>}
            {instruments.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
            <option value={MICROPHONE}>Microphone: {PLAYED[instrument]}</option>
            <option value={VOICE}>Microphone: {PLAYED.voice}</option>
          </select>
        </label>
        {!isMicrophone && (
          <Segments
            legend="Notes are written"
            name="play-in-way"
            choices={['time', 'steps']}
            names={['As you play', 'In steps, one by one']}
            chosen={way}
            choose={setWay}
          />
        )}
        {inTime ? (
          <Segments
            legend="Beat"
            name="play-in-beat"
            choices={['click', 'count', 'none']}
            names={[BEATS.click, BEATS.count, BEATS.none]}
            chosen={beat}
            choose={setBeat}
          />
        ) : (
          <p>Each note goes in at the cursor, with the editing bar’s length.</p>
        )}
        {hasBeat && (
          <>
            <label className="field">
              <span>Tempo, in beats a minute</span>
              <input
                type="number"
                inputMode="numeric"
                min={Math.ceil(SLOWEST / quarters)}
                max={Math.floor(FASTEST / quarters)}
                value={tempo ?? Math.round((scoreTempo / quarters) * 100) / 100}
                onChange={(event) => setTempo(event.target.value)}
                // Left empty, it is the score's again.
                onBlur={() => setTempo(tempo || undefined)}
              />
            </label>
            {isMicrophone && beat === 'click' && (
              <p>Wear headphones, so the click isn’t recorded.</p>
            )}
            <Fold name={isMicrophone ? 'Count-in and delay' : 'Count-in'}>
              <div className="form">
                <Segments
                  legend="Measures counted in"
                  name="play-in-count"
                  choices={[1, 2]}
                  names={['One', 'Two']}
                  chosen={countIn}
                  choose={setCountIn}
                />
                {isMicrophone && (
                  <>
                    <p>
                      {delayMeasured
                        ? `Delay measured ${MEASURED_AT.format(delayMeasured)}.`
                        : 'The first take measures the delay.'}
                    </p>
                    <button className="aside" onClick={forgetDelay}>
                      Measure again next time
                    </button>
                  </>
                )}
              </div>
            </Fold>
          </>
        )}
        {inTime && <p>Takes stay on this device, in “Record”.</p>}
      </div>
      {message && (
        <p className="problem" role="alert">
          {message}
        </p>
      )}
      <p role="status">{inWords(STATUS[phase] ?? '')}</p>
      {isHeard && (
        <canvas
          className="live-wave"
          ref={wave}
          width={PEAKS_SHOWN}
          height={96}
          aria-hidden="true"
        />
      )}
      <button className="primary" onClick={isIdle ? start : stopPlayIn}>
        {isIdle ? 'Start' : 'Stop'}
      </button>
    </Popover>
  )
}
