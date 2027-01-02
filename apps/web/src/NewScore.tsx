import { newScore, type Instrument, type Score } from '@gakufu/core'
import { useState } from 'react'
import { newId, saveList, saveScore, storeLacking } from './db.ts'
import { Icon, type IconName } from './icons.tsx'
import { INSTRUMENT_NAMES, INSTRUMENTS } from './instrument.ts'
import { loadSongs } from './lazy.ts'
import { notStored } from './Lists.tsx'
import { listAddress, newList } from './lists.ts'
import { UNNAMED } from './names.ts'

const NOT_STORED = 'The browser refused to store the score. '

// How many measures a tune has at first. More are added as they are needed.
const MEASURES = 16

function why(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

// What can be begun, each made at the press: a score for an instrument, a song, or
// a list. What it is called, its key, its time, and its instrument are changed
// where they stand, once it is open. Under them are the sample scores that the
// library lacks, each to be had again.
export function NewScore(props: {
  samples: Score[]
  onMade: (id: string) => void
}) {
  const { onMade } = props
  const [problem, setProblem] = useState<string>()

  async function makeScore(instrument: Instrument) {
    const score = newScore({
      id: newId(),
      title: UNNAMED.score,
      instrument,
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: MEASURES,
    })
    try {
      await saveScore(score)
    } catch (error) {
      return setProblem(NOT_STORED + why(error))
    }
    onMade(score.id)
  }

  async function makeSong() {
    try {
      const { beginSong } = await loadSongs()
      onMade(await beginSong(UNNAMED.song))
    } catch (error) {
      setProblem(why(error))
    }
  }

  // Its page, where it is named and its scores are chosen, opens then.
  async function makeList() {
    const list = newList(newId(), UNNAMED.list)
    try {
      await saveList(list)
    } catch (error) {
      return setProblem(notStored(error))
    }
    location.assign(listAddress(list.id))
  }

  async function addSample(sample: Score) {
    try {
      onMade(await storeLacking(sample))
    } catch (error) {
      setProblem(NOT_STORED + why(error))
    }
  }

  const begins = (icon: IconName, word: string, make: () => Promise<void>) => (
    <button
      key={word}
      onClick={() => {
        setProblem(undefined)
        void make()
      }}
    >
      <Icon name={icon} />
      <span>{word}</span>
    </button>
  )
  return (
    <>
      <div className="begun">
        {INSTRUMENTS.map((instrument) =>
          begins(instrument, INSTRUMENT_NAMES[instrument], () =>
            makeScore(instrument),
          ),
        )}
        {begins('song', 'Song', makeSong)}
        {begins('list', 'List', makeList)}
      </div>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {props.samples.length > 0 && (
        <fieldset>
          <legend>Sample scores</legend>
          <div className="choices">
            {props.samples.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => {
                  setProblem(undefined)
                  void addSample(sample)
                }}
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
