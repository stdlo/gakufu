import { newScore, type Score } from '@gakufu/core'
import { useRef, useState } from 'react'
import { newId, saveList, saveScore, storeLacking } from './db.ts'
import { INSTRUMENT_NAMES, INSTRUMENTS } from './instrument.ts'
import { loadSongs } from './lazy.ts'
import { notStored } from './Lists.tsx'
import { listAddress, newList } from './lists.ts'
import { MAJOR_KEYS } from './musicKeys.ts'
import { tooLongFor } from './names.ts'

const TIMES = ['2/4', '3/4', '4/4', '6/8', '2/2', '3/8', '9/8', '12/8']

const NOT_STORED = 'The browser refused to store the score. '

// What can be begun, with the name each has on the form.
const KINDS = [
  ['score', 'Score'],
  ['song', 'Song'],
  ['list', 'List'],
] as const

type Kind = (typeof KINDS)[number][0]

// The form a score, a song, or a list is begun from, and under it the sample
// scores that the library lacks, each to be had again.
export function NewScore(props: {
  samples: Score[]
  onMade: (id: string) => void
}) {
  const [problem, setProblem] = useState<string>()
  const [kind, setKind] = useState<Kind>('score')
  const title = useRef<HTMLInputElement>(null)
  const measures = useRef<HTMLInputElement>(null)
  const artist = useRef<HTMLInputElement>(null)

  function refuse(why: string, field: HTMLInputElement | null) {
    setProblem(why)
    field?.focus()
  }

  async function make(form: FormData) {
    setProblem(undefined)
    const named = String(form.get('title')).trim()
    if (!named) {
      const lacks = kind === 'list' ? 'name' : 'title'
      return refuse(`A ${kind} needs a ${lacks}.`, title.current)
    }
    if (kind === 'list') return makeList(named)
    const tooLong = tooLongFor('title', named)
    if (tooLong) return refuse(tooLong, title.current)
    if (kind === 'song') {
      return makeSong(named, String(form.get('artist')).trim())
    }
    const count = Number(form.get('measures'))
    if (!Number.isInteger(count) || count < 1) {
      return refuse('Measures: a whole number, 1 or more.', measures.current)
    }
    const [beats, beatType] = String(form.get('time')).split('/').map(Number)
    const score = newScore({
      id: newId(),
      title: named,
      instrument:
        INSTRUMENTS.find((name) => name === form.get('instrument')) ?? 'piano',
      key: { fifths: Number(form.get('key')), mode: 'major' },
      time: { beats: beats ?? 4, beatType: beatType ?? 4 },
      measures: count,
    })
    try {
      await saveScore(score)
    } catch (error) {
      return setProblem(
        NOT_STORED + (error instanceof Error ? error.message : String(error)),
      )
    }
    props.onMade(score.id)
  }

  async function makeSong(title: string, by: string) {
    const tooLong = tooLongFor('composer', by)
    if (tooLong) return refuse(tooLong, artist.current)
    try {
      const { beginSong } = await loadSongs()
      props.onMade(await beginSong(title, by))
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  // Its page, where its scores are chosen, opens then.
  async function makeList(name: string) {
    const list = newList(newId(), name)
    try {
      await saveList(list)
    } catch (error) {
      return setProblem(notStored(error))
    }
    location.hash = listAddress(list.id)
  }

  async function addSample(sample: Score) {
    setProblem(undefined)
    let id: string
    try {
      id = await storeLacking(sample)
    } catch (error) {
      return setProblem(
        NOT_STORED + (error instanceof Error ? error.message : String(error)),
      )
    }
    props.onMade(id)
  }

  return (
    <>
      <form
        className="form"
        noValidate
        // Not an action, which would empty the boxes when a score is refused.
        onSubmit={(event) => {
          event.preventDefault()
          void make(new FormData(event.currentTarget))
        }}
      >
        <div className="segmented" role="radiogroup" aria-label="Kind">
          {KINDS.map(([one, name]) => (
            <label key={one}>
              <input
                type="radio"
                name="kind"
                checked={kind === one}
                onChange={() => setKind(one)}
              />
              <span>{name}</span>
            </label>
          ))}
        </div>
        <label className="field">
          <span>{kind === 'list' ? 'Name' : 'Title'}</span>
          <input
            name="title"
            ref={title}
            // What is typed after New is the title, whatever kind is chosen
            // over it.
            data-starts
            autoComplete="off"
            maxLength={kind === 'list' ? 80 : undefined}
          />
        </label>
        {kind === 'song' && (
          <label className="field">
            <span>Artist</span>
            <input name="artist" ref={artist} autoComplete="off" />
          </label>
        )}
        {kind === 'score' && (
          <div className="fields">
            <label className="field">
              <span>Instrument</span>
              <select name="instrument" defaultValue="piano">
                {INSTRUMENTS.map((instrument) => (
                  <option key={instrument} value={instrument}>
                    {INSTRUMENT_NAMES[instrument]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Key</span>
              <select name="key" defaultValue="0">
                {MAJOR_KEYS.map((name, index) => (
                  <option key={name} value={index - 7}>
                    {name} major
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Time</span>
              <select name="time" defaultValue="4/4">
                {TIMES.map((time) => (
                  <option key={time}>{time}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Measures</span>
              <input
                name="measures"
                ref={measures}
                type="number"
                min="1"
                defaultValue="16"
              />
            </label>
          </div>
        )}
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <button type="submit" className="primary">
          Make a {kind}
        </button>
      </form>
      {props.samples.length > 0 && (
        <fieldset>
          <legend>Sample scores</legend>
          <div className="choices">
            {props.samples.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => void addSample(sample)}
              >
                {sample.title}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </>
  )
}
