import type { ChordNote, Instrument, Score } from '@gakufu/core'
import { useMemo, useState } from 'react'
import { countOutOfRange, INSTRUMENT_NAMES, INSTRUMENTS } from './instrument.ts'
import { keepPart } from './newScores.ts'
import { Popover } from './Popover.tsx'
import {
  hasChords,
  leftOut,
  linesFor,
  nameOfLine,
  pitchesFor,
  playsOneNote,
  type Pitched,
} from './takenParts.ts'

const ID = 'part-as-score'

// The score a part is asked for from, the part that is meant until another is
// chosen, and the instrument, when one was named.
type Asked = { score: Score; part: number; instrument?: Instrument }

// Opens the form for a score, made anew each time by its number.
export function usePartAsScore() {
  const [asked, setAsked] = useState<Asked & { number: number }>()
  function ask(next: Asked) {
    setAsked((last) => ({ ...next, number: (last?.number ?? 0) + 1 }))
    document.getElementById(ID)?.showPopover()
  }
  return { asked, ask }
}

function nameOfPitched({ name, score }: Pitched): string {
  const count = score.parts.reduce(
    (sum, part) => sum + countOutOfRange(part),
    0,
  )
  return count === 0 ? name : `${name}, ${count} out of range`
}

// What is taken from a score for an instrument, each question asked only
// where the score gives more than one answer, and what stays behind.
function PartForm(props: { asked: Asked; onMade: (id: string) => void }) {
  const { score, part, instrument: named } = props.asked
  const own = score.parts[part]?.instrument
  const [instrument, setInstrument] = useState(
    named ?? INSTRUMENTS.find((name) => name !== own) ?? 'piano',
  )
  const [lineName, setLineName] = useState<string>()
  const [chordNote, setChordNote] = useState<ChordNote>('highest')
  // The pitch chosen, until another answer brings other pitches.
  const [pitchName, setPitchName] = useState<string>()
  const [problem, setProblem] = useState<string>()

  const lines = useMemo(
    () =>
      linesFor(score, instrument).map((line) => ({
        line,
        name: nameOfLine(score, line),
      })),
    [score, instrument],
  )
  const chosen =
    lines.find(({ name }) => name === lineName) ??
    lines.find(({ line }) => line.part === part) ??
    lines[0]
  const line = chosen?.line
  const pitches = useMemo(
    () =>
      line
        ? pitchesFor(score, { line, instrument, chordNote }).map((pitched) => ({
            ...pitched,
            says: nameOfPitched(pitched),
          }))
        : [],
    [score, line, instrument, chordNote],
  )
  const pitched = pitches.find(({ name }) => name === pitchName) ?? pitches[0]
  if (!chosen || !line || !pitched) return null

  const left = leftOut(score, { line, instrument, chordNote })
  const asksPitch = pitches.length > 1 || pitched.says !== pitched.name

  async function make(made: Score, name: string) {
    setProblem(undefined)
    try {
      props.onMade(await keepPart(made, name))
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault()
        const from = score.parts[line.part]?.instrument
        void make(
          pitched.score,
          from === instrument ? chosen.name.toLowerCase() : instrument,
        )
      }}
    >
      <label className="field">
        <span>Instrument</span>
        <select
          value={instrument}
          onChange={(event) => {
            const next = INSTRUMENTS.find((name) => name === event.target.value)
            if (!next) return
            setInstrument(next)
            setPitchName(undefined)
          }}
        >
          {INSTRUMENTS.map((name) => (
            <option key={name} value={name}>
              {INSTRUMENT_NAMES[name]}
            </option>
          ))}
        </select>
      </label>
      {lines.length > 1 && (
        <label className="field">
          <span>Take</span>
          <select
            value={chosen.name}
            onChange={(event) => {
              setLineName(event.target.value)
              setPitchName(undefined)
            }}
          >
            {lines.map(({ name }) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      )}
      {playsOneNote(instrument) && hasChords(score, line) && (
        <label className="field">
          <span>Of a chord</span>
          <select
            value={chordNote}
            onChange={(event) => {
              setChordNote(
                event.target.value === 'lowest' ? 'lowest' : 'highest',
              )
              setPitchName(undefined)
            }}
          >
            <option value="highest">Highest note</option>
            <option value="lowest">Lowest note</option>
          </select>
        </label>
      )}
      {asksPitch && (
        <label className="field">
          <span>Pitch</span>
          <select
            value={pitched.name}
            onChange={(event) => setPitchName(event.target.value)}
          >
            {pitches.map(({ name, says }) => (
              <option key={name} value={name}>
                {says}
              </option>
            ))}
          </select>
        </label>
      )}
      {left.length > 0 && <p>{`Left out: ${left.join(', ')}.`}</p>}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <button type="submit" className="primary">
        Make a score
      </button>
    </form>
  )
}

// Asks what to take out of a score for an instrument, and makes a new score
// of it. The score it is from is never changed.
export function PartAsScore(props: {
  asked: (Asked & { number: number }) | undefined
  standsUnder?: string
  onMade: (id: string) => void
}) {
  const { asked, standsUnder, onMade } = props
  return (
    <Popover id={ID} title="Part as a new score" standsUnder={standsUnder}>
      {asked && <PartForm key={asked.number} asked={asked} onMade={onMade} />}
    </Popover>
  )
}
