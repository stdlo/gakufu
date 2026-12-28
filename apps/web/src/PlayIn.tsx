import {
  measureMetaAt,
  quartersIn,
  TAKE_GRIDS,
  tempoAt,
  tempoBeatOf,
  type TakeGrid,
} from '@gakufu/core'
import { useState } from 'react'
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

const GRID_NAMES: Record<TakeGrid, string> = {
  eighth: 'Eighths',
  sixteenth: 'Sixteenths',
  triplet: 'Triplets',
}

const STATUS: Record<string, string> = {
  starting: 'Starting…',
  fetching: 'Getting what hears chords ready…',
  measuring:
    'Measuring how late the microphone hears the speakers: four clicks.',
  counting: 'Counting in…',
  playing: TAKING,
  recording:
    'Recording. Stop, or Esc, ends it and writes it down. Cancel drops it.',
  transcribing: 'Writing down what was recorded. Cancel, or Esc, drops it.',
  steps: 'Each key writes a note. Press Stop, or Esc, to end.',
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

// Playing music in, from a MIDI instrument or a microphone. It opens
// from the editing bar as a popover that stays while a take is played,
// showing only its Stop then, and for a recorded take its Cancel and how
// far the writing down is. The browser is asked for the instrument or
// the microphone when Start is pressed, never before.
export function PlayIn() {
  const { phase, progress, message, instruments, delayMeasured } = usePlayIn()
  const scoreTempo = useEditor((editor) =>
    tempoAt(editor.score, takeStart(editor).measure),
  )
  // A tempo is shown and typed in the beat of the measure.
  const beat = useEditor((editor) =>
    quartersIn(
      tempoBeatOf(measureMetaAt(editor.score, takeStart(editor).measure)),
    ),
  )
  const isPiano = useEditor(
    (editor) =>
      editor.score.parts[takeStart(editor).part]?.instrument === 'piano',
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
  const source = isThere ? chosenSource : ''
  const isRecorded = source === RECORDING
  // Both hear through the microphone; only one line is written as played.
  const isLine = source === MICROPHONE
  const isMicrophone = isLine || isRecorded
  const inTime = isMicrophone || way === 'time'
  // A recorded take is ended with Stop once it is heard, and dropped with
  // Cancel at any moment.
  const canStop = !isRecorded || phase === 'counting' || phase === 'recording'

  function start() {
    const chosen = Number(tempo) * beat || scoreTempo
    void startPlayIn({
      source,
      way,
      tempo: Math.min(FASTEST, Math.max(SLOWEST, chosen)),
      grid,
      countIn,
      clickThrough,
      hands: isPiano ? hands : 'staff',
    })
  }

  return (
    <Popover
      id="play-in"
      title="Play in"
      staysOpen
      isHeld={!isIdle}
      onOpen={() => void findInstruments()}
      onClose={cancelPlayIn}
    >
      <div className="form" hidden={!isIdle}>
        <label className="field">
          <span>From</span>
          <select
            value={source}
            onChange={(event) => setSource(event.target.value)}
          >
            <option value="">Every MIDI instrument connected</option>
            {instruments.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
            <option value={MICROPHONE}>Microphone, one line of notes</option>
            <option value={RECORDING}>Microphone, chords (slower)</option>
          </select>
        </label>
        {isMicrophone ? (
          <>
            {isLine ? (
              <p>
                One note at a time, in the range of the part&rsquo;s instrument.
                The same note again is heard when it is tongued or plucked
                afresh; tongued very softly, it may be heard as one long note.
              </p>
            ) : (
              <RecordedTakeWords />
            )}
            <p>
              {delayMeasured
                ? 'How late the microphone hears the speakers was last ' +
                  `measured on ${MEASURED_AT.format(delayMeasured)}. ` +
                  'Headphones need a measurement of their own, when put on ' +
                  'and when taken off.'
                : 'The first take measures how late the microphone hears the ' +
                  'speakers.'}
            </p>
            <button className="aside" onClick={forgetDelay}>
              Measure it again next time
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
            <span>Click while playing, after the count</span>
          </label>
          {isPiano && !isLine && (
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
          <p>
            A measure you play notes in is replaced whole, in this voice. One
            you rest through is kept.
            {!isMicrophone && ' The sustain pedal is ignored.'}
          </p>
        </div>
        {!inTime && (
          <p>
            Each note or chord goes in at the cursor with the length the editing
            bar shows. The sustain pedal is ignored.
          </p>
        )}
      </div>
      {message && (
        <p className="problem" role="alert">
          {message}
        </p>
      )}
      <p role="status">{STATUS[phase]}</p>
      {phase === 'transcribing' && (
        <progress aria-label="How much is written down" value={progress} />
      )}
      {(isIdle || canStop) && (
        <button className="primary" onClick={isIdle ? start : stopPlayIn}>
          {isIdle ? 'Start' : 'Stop'}
        </button>
      )}
      {isRecorded && !isIdle && <button onClick={cancelPlayIn}>Cancel</button>}
    </Popover>
  )
}

// What a recorded take is for, and what to expect of it, from what it did
// on recordings of a simple two-hand piano piece and of guitar chords.
function RecordedTakeWords() {
  return (
    <>
      <p>
        For chords and two hands, on a piano or a guitar. Play to the click,
        then press Stop: the recording is written down, which takes a few
        seconds for each minute played, and goes in as one step for Undo.
      </p>
      <p>
        It makes mistakes to correct. In a simple piece about one note in ten is
        missing, and about one in thirteen was never played; a fast passage
        loses more than a third of its notes. A measure with a note it was
        unsure of is tinted until you change it or pass it with Enter. Slow,
        steady playing to the click reads best.
      </p>
      <p>
        Wear headphones for the click, or turn it off after the count: the
        microphone hearing the click costs notes.
      </p>
      <p>
        The first time, about 1 MB is fetched for this, and kept for use with no
        network. Nothing recorded leaves this page, and the recording is dropped
        as soon as its notes are written.
      </p>
    </>
  )
}
