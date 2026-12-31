import {
  measureMetaAt,
  partAt,
  quartersIn,
  TAKE_GRIDS,
  tempoAt,
  tempoBeatOf,
  type Score,
  type TakeGrid,
} from '@gakufu/core'
import { useState } from 'react'
import { hasMidi } from './midiInput.ts'
import {
  cancelPlayIn,
  findInstruments,
  forgetDelay,
  MICROPHONE,
  RECORDING,
  startPlayIn,
  stopPlayIn,
  type PlayInChoices,
} from './playIn.ts'
import { TAKING } from './playInRefusal.ts'
import { usePlayIn } from './playInState.ts'
import { Popover } from './Popover.tsx'
import { chooseSetting, useSettings } from './settings.ts'
import { useEditor } from './store.ts'
import { takeStart } from './take.ts'
import { inWords, usePointer, type Told } from './pointer.ts'

const GRID_NAMES: Record<TakeGrid, string> = {
  eighth: 'Eighths',
  sixteenth: 'Sixteenths',
  triplet: 'Triplets',
}

const STATUS: Record<string, Told | string> = {
  starting: 'Starting…',
  fetching: 'Getting ready to hear chords…',
  measuring: 'Measuring the microphone’s delay: four clicks.',
  counting: 'Counting in…',
  playing: TAKING,
  recording: {
    keys: 'Recording. Stop or Esc writes it down. Cancel drops it.',
    touch: 'Recording. “Stop” writes it down. “Cancel” drops it.',
  },
  transcribing: 'Writing it down. Cancel drops it.',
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

// Playing music in, from a MIDI instrument or a microphone. It opens
// from the editing bar as a popover that stays while a take is played,
// showing only its Stop then, and for a recorded take its Cancel and how
// far the writing down is. The browser is asked for the instrument or
// the microphone when Start is pressed, never before.
export function PlayIn() {
  const { phase, progress, message, instruments, delayMeasured } = usePlayIn()
  const scoreTempo = useEditor((editor) =>
    scoreTempoAt(editor.score, takeStart(editor).measure),
  )
  // A tempo is shown and typed in the beat of the measure.
  const beat = useEditor((editor) =>
    quartersIn(
      tempoBeatOf(measureMetaAt(editor.score, takeStart(editor).measure)),
    ),
  )
  const hasTwoStaves = useEditor(
    (editor) => partAt(editor.score, takeStart(editor).part).staves.length > 1,
  )
  const [chosenSource, setSource] = useState('')
  const [way, setWay] = useState<PlayInChoices['way']>('time')
  // The tempo as it is typed, and none while it is the score's.
  const [tempo, setTempo] = useState<string>()
  const [grid, setGrid] = useState<TakeGrid>('eighth')
  const [countIn, setCountIn] = useState(1)
  const [clickThrough, setClickThrough] = useState(true)
  // A take goes where the last one was told to, but with measures selected on
  // both staves it goes to both until it is told otherwise here.
  const { hands: lastHands } = useSettings()
  const [chosenHands, setHands] = useState<PlayInChoices['hands']>()
  const onBothStaves = useEditor(
    ({ mode }) => mode.name === 'measures' && mode.staves === 'part',
  )
  const hands = chosenHands ?? (onBothStaves ? 'hands' : lastHands)
  const isIdle = phase === 'idle'
  // An instrument that is no longer connected can't be chosen.
  const isThere =
    chosenSource === MICROPHONE ||
    chosenSource === RECORDING ||
    instruments.some(({ id }) => id === chosenSource)
  // A finger is not offered what its browser can't hear, as on an iPad.
  const isByTouch = usePointer() === 'touch'
  const offersMidi = hasMidi() || !isByTouch
  const source = isThere ? chosenSource : offersMidi ? '' : MICROPHONE
  const isRecorded = source === RECORDING
  // Both hear through the microphone; only one line is written as played.
  const isLine = source === MICROPHONE
  const isMicrophone = isLine || isRecorded
  const inTime = isMicrophone || way === 'time'

  function start() {
    const chosen = Number(tempo) * beat || scoreTempo
    void startPlayIn({
      source,
      way,
      tempo: Math.min(FASTEST, Math.max(SLOWEST, chosen)),
      grid,
      countIn,
      clickThrough,
      hands: hasTwoStaves ? hands : 'staff',
    })
  }

  return (
    <Popover
      id="play-in"
      title="Play in"
      isWide={isRecorded && isIdle}
      staysOpen
      isHeld={!isIdle}
      standsUnder="menu-more"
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
            <option value={MICROPHONE}>Microphone, one line</option>
            <option value={RECORDING}>Microphone, chords (slower)</option>
          </select>
        </label>
        {isMicrophone ? (
          <>
            {isLine ? (
              <p>One note at a time, in the instrument’s range.</p>
            ) : (
              <RecordedTakeWords />
            )}
            <p>
              {delayMeasured
                ? `Delay measured ${MEASURED_AT.format(delayMeasured)}.`
                : 'The first take measures the delay.'}
            </p>
            <button className="aside" onClick={forgetDelay}>
              Measure again next time
            </button>
          </>
        ) : (
          <Segments
            legend="Notes are written"
            name="play-in-way"
            choices={['time', 'steps']}
            names={['In time, to a click', 'In steps, one by one']}
            chosen={way}
            choose={setWay}
          />
        )}
        <div className="form" hidden={!inTime}>
          <label className="field">
            <span>Tempo, in beats a minute</span>
            <input
              type="number"
              inputMode="numeric"
              min={Math.ceil(SLOWEST / beat)}
              max={Math.floor(FASTEST / beat)}
              value={tempo ?? Math.round((scoreTempo / beat) * 100) / 100}
              onChange={(event) => setTempo(event.target.value)}
              // Left empty, it is the score's again.
              onBlur={() => setTempo(tempo || undefined)}
            />
          </label>
          <Segments
            legend="Shortest note"
            name="play-in-grid"
            choices={TAKE_GRIDS}
            names={TAKE_GRIDS.map((choice) => GRID_NAMES[choice])}
            chosen={grid}
            choose={setGrid}
          />
          <Segments
            legend="Measures counted in"
            name="play-in-count"
            choices={[1, 2]}
            names={['One', 'Two']}
            chosen={countIn}
            choose={setCountIn}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={clickThrough}
              onChange={(event) => setClickThrough(event.target.checked)}
            />
            <span>Click after the count</span>
          </label>
          {hasTwoStaves && !isLine && (
            <Segments
              legend="Notes go to"
              name="play-in-hands"
              choices={['staff', 'hands']}
              names={['This staff only', 'Both, split at middle C']}
              chosen={hands}
              choose={(choice) => {
                setHands(choice)
                chooseSetting('hands', choice)
              }}
            />
          )}
          <p>A measure you play in is replaced whole.</p>
        </div>
        {!inTime && (
          <p>Each note goes in at the cursor, with the editing bar’s length.</p>
        )}
      </div>
      {message && (
        <p className="problem" role="alert">
          {message}
        </p>
      )}
      <p role="status">{inWords(STATUS[phase] ?? '')}</p>
      {phase === 'transcribing' && (
        <progress aria-label="How much is written down" value={progress} />
      )}
      {phase !== 'transcribing' && (
        <button className="primary" onClick={isIdle ? start : stopPlayIn}>
          {isIdle ? 'Start' : 'Stop'}
        </button>
      )}
      {isRecorded && !isIdle && <button onClick={cancelPlayIn}>Cancel</button>}
    </Popover>
  )
}

// What to do for a recorded take, and what stays on the device.
function RecordedTakeWords() {
  return (
    <>
      <p>Play to the click, with headphones on. Expect mistakes.</p>
      <p>Nothing recorded leaves this page.</p>
    </>
  )
}
