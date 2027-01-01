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
import { nameOf } from './noteName.ts'
import { centsText, readingOf, type Reading } from './reading.ts'
import { Stepper } from './Stepper.tsx'
import { chooseForTools, isKeyOf, useToolSettings } from './toolSettings.ts'
import { TunerDial } from './TunerDial.tsx'
import { useListening, type Listening } from './useListening.ts'
import { useToolKeys } from './useToolKeys.ts'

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

// The small print under the word: which string it is, and how far off.
function inDetail({ string, cents, isInTune }: Reading, strings: number) {
  const which = string === undefined ? [] : [`String ${strings - string}`]
  return [...which, ...(isInTune ? [] : [centsText(cents)])].join(' · ')
}

// A tuning as it is chosen: its name, then its strings from the lowest.
function withItsNotes({ name, strings, hasFlats }: Tuning): string {
  const notes = strings.map((note) => nameOf(note, hasFlats).letter)
  return `${name} · ${notes.join(' ')}`
}

// The six strings, from the lowest. The tuner follows whichever it hears, and
// a press holds it to one string, whose note sounds, until that one is
// pressed again.
function Strings(props: {
  tuning: Tuning
  held: number | undefined
  // The one that is heard.
  played: number | undefined
  onPress: (string: number) => void
}) {
  const { tuning, held, played } = props
  const { strings, hasFlats } = tuning
  return (
    <div className="tuner-strings" role="group" aria-label="Strings">
      {strings.map((note, string) => {
        const { letter } = nameOf(note, hasFlats)
        const number = strings.length - string
        return (
          <button
            key={string}
            aria-label={`String ${number}, ${letter}`}
            aria-pressed={held === string}
            data-played={played === string || undefined}
            aria-description={
              held === string
                ? 'Follow any string again'
                : 'Hear it, and tune it alone'
            }
            onClick={() => props.onPress(string)}
          >
            <strong>{letter}</strong>
            <span>{number}</span>
          </button>
        )
      })}
    </div>
  )
}

function TuningMenu({ tuningName }: { tuningName: TuningName }) {
  return (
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
  )
}

export function Tuner() {
  const { a, tunes, tuning: tuningName } = useToolSettings()
  const isGuitar = tunes === 'guitar'
  const tuning: Tuning = TUNINGS[tuningName]
  const [held, setHeld] = useState<number>()
  const [reading, setReading] = useState<Reading>()
  const tunedTo = {
    a,
    strings: isGuitar ? tuning.strings : undefined,
    picked: isGuitar ? held : undefined,
  }
  const listening = useListening((shown) =>
    setReading((before) => shown && readingOf(shown, tunedTo, before)),
  )
  const { phase, problem, isRinging } = listening
  const toggle = phase === 'off' ? listening.start : listening.stop
  useToolKeys({ ' ': toggle })

  function press(string: number) {
    if (string === held) {
      setHeld(undefined)
      listening.clear()
      return
    }
    setHeld(string)
    listening.sound(hertzOf(tuning.strings[string] ?? 0, a))
  }

  function tune(what: 'guitar' | 'any') {
    listening.clear()
    chooseForTools({ tunes: what })
  }

  const heldNote =
    isGuitar && held !== undefined ? tuning.strings[held] : undefined
  const note = reading?.note ?? heldNote
  const name =
    note === undefined ? undefined : nameOf(note, isGuitar && tuning.hasFlats)
  const off = reading && wayOff(reading, isGuitar)
  return (
    <main className="tuner" data-help="tools">
      <div
        className="tool-face tuner-face"
        data-sounding={reading?.isSounding || undefined}
        data-in-tune={reading?.isInTune || undefined}
      >
        <p className="tuner-note">
          {name?.letter}
          {!isGuitar && <sub>{name?.octave}</sub>}
        </p>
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
        <p className="tuner-cents">
          {reading && inDetail(reading, tuning.strings.length)}
        </p>
        <TunerDial
          cents={reading?.cents}
          isInTune={reading?.isInTune === true}
        />
      </div>
      <div className="tool-work">
        {isGuitar ? (
          <Strings
            tuning={tuning}
            held={held}
            played={reading?.string}
            onPress={press}
          />
        ) : (
          <div className="tuner-piano">
            <p>
              Pianos need a lever and mutes: most keys have several strings.
            </p>
            <p>Their lowest and highest keys are a little wide on purpose.</p>
          </div>
        )}
        <div className="tool-line whole">
          {isGuitar && <TuningMenu tuningName={tuningName} />}
          <Stepper
            label="A in hertz"
            value={a}
            range={A_RANGE}
            less="A lower"
            more="A higher"
            before="A"
            onNumber={(hertz) => chooseForTools({ a: hertz })}
          />
        </div>
        <div className="segmented" role="group" aria-label="What to tune">
          <button aria-pressed={isGuitar} onClick={() => tune('guitar')}>
            Guitar
          </button>
          <button aria-pressed={!isGuitar} onClick={() => tune('any')}>
            Any note
          </button>
        </div>
        <button
          className="large primary tool-go"
          aria-keyshortcuts="Space"
          onClick={toggle}
        >
          {phase === 'off' ? 'Start' : 'Stop'}
        </button>
      </div>
    </main>
  )
}
