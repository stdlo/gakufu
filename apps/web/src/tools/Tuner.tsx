import { pitchFromMidi } from '@gakufu/core/chordText'
import {
  A_RANGE,
  hertzOf,
  TUNING_GROUPS,
  TUNINGS,
  type Tuning,
  type TuningName,
} from '@gakufu/tools'
import { useState } from 'react'
import { Icon } from '../icons.tsx'
import { NumberField } from './NumberField.tsx'
import { centsText, readingOf, type Reading } from './reading.ts'
import { chooseForTools, isKeyOf, useToolSettings } from './toolSettings.ts'
import { TunerScale } from './TunerScale.tsx'
import { useListening, type Listening } from './useListening.ts'
import { useToolKeys } from './useToolKeys.ts'

type Named = { letter: string; octave: number }

const WITH_SHARPS = { fifths: 0, mode: 'major' } as const
const WITH_FLATS = { fifths: -3, mode: 'major' } as const

function nameOf(note: number, hasFlats = false): Named {
  const key = hasFlats ? WITH_FLATS : WITH_SHARPS
  const { step, alter, octave } = pitchFromMidi(note, key)
  const sign = alter === 0 ? '' : alter < 0 ? '♭' : '♯'
  return { letter: step + sign, octave }
}

// What there is to do before a note is heard.
function whatToDo({ phase }: Listening, isGuitar: boolean): string {
  if (phase === 'asking') return 'Allow the microphone.'
  if (phase === 'on') return isGuitar ? 'Play a string.' : 'Play a note.'
  return isGuitar
    ? 'Press Start, then play a string.'
    : 'Press Start, then play a note.'
}

// Which way the note is off: a string is turned, and a voice, a recorder, or a
// piano's key is only told of.
function wayOff({ cents, isInTune }: Reading, isGuitar: boolean) {
  if (isInTune) return { word: 'In tune', icon: 'check' } as const
  return cents < 0
    ? ({ word: isGuitar ? 'Tighten' : 'Too low', icon: 'up' } as const)
    : ({ word: isGuitar ? 'Loosen' : 'Too high', icon: 'down' } as const)
}

// A tuning as it is chosen: its name, then its strings from the lowest.
function withItsNotes({ name, strings, hasFlats }: Tuning): string {
  const notes = strings.map((note) => nameOf(note, hasFlats).letter)
  return `${name} · ${notes.join(' ')}`
}

// The six strings, from the lowest, under the tuning they are in. A press
// picks a string and sounds its note.
function Strings(props: {
  tuningName: TuningName
  picked: number | undefined
  // The one that is heard.
  played: number | undefined
  onPick: (string: number) => void
  onAuto: () => void
}) {
  const { tuningName, picked, played } = props
  const { strings, hasFlats }: Tuning = TUNINGS[tuningName]
  return (
    <div className="tuner-strings">
      <div>
        <select
          aria-label="Tuning"
          value={tuningName}
          onChange={({ target: { value } }) => {
            if (isKeyOf(TUNINGS, value)) chooseForTools({ tuning: value })
          }}
        >
          {TUNING_GROUPS.map(({ name, tunings }) => (
            <optgroup key={name} label={name}>
              {tunings.map((key) => (
                <option key={key} value={key}>
                  {withItsNotes(TUNINGS[key])}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button
          aria-pressed={picked === undefined}
          aria-description="Find the string by itself"
          onClick={props.onAuto}
        >
          Auto
        </button>
      </div>
      <div role="group" aria-label="Strings">
        {strings.map((note, string) => {
          const { letter } = nameOf(note, hasFlats)
          const number = strings.length - string
          return (
            <button
              key={string}
              className="large"
              aria-label={`String ${number}, ${letter}`}
              aria-pressed={picked === string}
              data-played={played === string || undefined}
              aria-description="Hear it, and tune it"
              onClick={() => props.onPick(string)}
            >
              <strong>{letter}</strong>
              <span>{number}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function Tuner() {
  const { a, tunes, tuning: tuningName } = useToolSettings()
  const isGuitar = tunes === 'guitar'
  const tuning: Tuning = TUNINGS[tuningName]
  const [picked, setPicked] = useState<number>()
  const [reading, setReading] = useState<Reading>()
  const tunedTo = {
    a,
    strings: isGuitar ? tuning.strings : undefined,
    picked: isGuitar ? picked : undefined,
  }
  const listening = useListening((shown) =>
    setReading((before) => shown && readingOf(shown, tunedTo, before)),
  )
  const { phase, problem, isRinging } = listening
  const toggle = phase === 'off' ? listening.start : listening.stop
  useToolKeys({ ' ': toggle })

  function pick(string: number) {
    setPicked(string)
    listening.sound(hertzOf(tuning.strings[string] ?? 0, a))
  }

  function tune(what: 'guitar' | 'any') {
    listening.clear()
    chooseForTools({ tunes: what })
  }

  const pickedNote =
    isGuitar && picked !== undefined ? tuning.strings[picked] : undefined
  const note = reading?.note ?? pickedNote
  const name =
    note === undefined ? undefined : nameOf(note, isGuitar && tuning.hasFlats)
  const off = reading && wayOff(reading, isGuitar)
  return (
    <main className="tuner" data-help="tools">
      <div className="segmented" role="group" aria-label="What to tune">
        <button aria-pressed={isGuitar} onClick={() => tune('guitar')}>
          Guitar
        </button>
        <button aria-pressed={!isGuitar} onClick={() => tune('any')}>
          Any note
        </button>
      </div>
      <div
        className="tuner-face"
        data-sounding={reading?.isSounding || undefined}
      >
        <p className="tuner-note">
          {name?.letter}
          {!isGuitar && <sub>{name?.octave}</sub>}
        </p>
        <TunerScale
          cents={reading?.cents}
          isInTune={reading?.isInTune === true}
        />
        <p className="tuner-cents">{reading && centsText(reading.cents)}</p>
        {problem ? (
          <p className="problem" role="alert">
            {problem}
          </p>
        ) : (
          <p className={off ? 'tuner-way' : undefined} role="status">
            {off && !isRinging && (
              <>
                <span className="tuner-said">{name?.letter}</span>
                <Icon name={off.icon} />
              </>
            )}
            {isRinging
              ? 'Listen.'
              : (off?.word ?? whatToDo(listening, isGuitar))}
          </p>
        )}
      </div>
      {isGuitar ? (
        <Strings
          tuningName={tuningName}
          picked={picked}
          played={reading?.string}
          onPick={pick}
          onAuto={() => {
            setPicked(undefined)
            listening.clear()
          }}
        />
      ) : (
        <div className="tuner-piano">
          <p>Pianos need a lever and mutes: most keys have several strings.</p>
          <p>Their lowest and highest keys are a little wide on purpose.</p>
        </div>
      )}
      <button
        className="large primary tool-go"
        aria-keyshortcuts="Space"
        onClick={toggle}
      >
        {phase === 'off' ? 'Start' : 'Stop'}
      </button>
    </main>
  )
}

// What is set for the tuner once, and not at each use.
export function TunerSettings() {
  const { a } = useToolSettings()
  return (
    <NumberField
      label="A in hertz"
      value={a}
      range={A_RANGE}
      onNumber={(hertz) => chooseForTools({ a: hertz })}
    />
  )
}
