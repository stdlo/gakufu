import {
  guitarStudy,
  importMusicXml,
  newScore,
  odeToJoy,
  readMxl,
  scoreFromFile,
  type ImportReport,
  type Instrument,
  type Score,
} from '@gakufu/core'
import { useEffect, useRef, useState } from 'react'
import { deleteScore, listScores, newId, saveScore, type Stored } from './db.ts'
import { Icon } from './icons.tsx'
import { ImportPdf } from './ImportPdf.tsx'
import { Options } from './Options.tsx'

const KEYS = [
  'C♭',
  'G♭',
  'D♭',
  'A♭',
  'E♭',
  'B♭',
  'F',
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F♯',
  'C♯',
]
const INSTRUMENTS: Instrument[] = ['piano', 'recorder', 'guitar']
const TIMES = ['2/4', '3/4', '4/4', '6/8', '2/2', '3/8', '9/8', '12/8']

function open(id: string): void {
  location.hash = `#/score/${encodeURIComponent(id)}`
}

// The largest file opened. A long score is well under a megabyte.
const MOST_BYTES = 20 * 1024 * 1024

// What a chosen file holds: a Gakufu file is JSON, a compressed
// MusicXML file is a zip archive, which starts with "PK", and MusicXML
// is XML.
function readScore(bytes: Uint8Array): {
  score: Score
  report: ImportReport | undefined
} {
  if (bytes.length > MOST_BYTES) throw new Error('The file is too large.')
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b
  const text = zipped ? readMxl(bytes) : new TextDecoder().decode(bytes)
  const start = text.trimStart()
  if (!zipped && start.startsWith('{')) {
    return { score: scoreFromFile(text, newId()), report: undefined }
  }
  if (!start.startsWith('<')) {
    throw new Error('It is neither a Gakufu file nor MusicXML.')
  }
  return importMusicXml(text, newId())
}

export function Library(props: {
  onImported: (id: string, report: ImportReport) => void
}) {
  const [scores, setScores] = useState<Stored[]>()
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [reading, setReading] = useState(false)
  const [deleting, setDeleting] = useState<string>()
  const [problem, setProblem] = useState<string>()
  const filePicker = useRef<HTMLInputElement>(null)

  useEffect(() => {
    listScores()
      .then(async (stored) => {
        if (stored.length > 0) return setScores(stored)
        // An empty library opens with the two sample scores.
        await saveScore(odeToJoy())
        await saveScore(guitarStudy())
        setScores(await listScores())
      })
      .catch((error: unknown) =>
        setProblem(
          'The library could not be opened. ' +
            (error instanceof Error ? error.message : String(error)),
        ),
      )
  }, [])

  async function openFile(file: File | undefined) {
    if (!file) return
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const { score, report } = readScore(bytes)
      const fallback = file.name.replace(/\.[^.]+$/, '')
      const titled = score.title.trim() ? score : { ...score, title: fallback }
      await saveScore(titled)
      if (report) props.onImported(titled.id, report)
      else open(titled.id)
    } catch (error) {
      setProblem(
        `${file.name} could not be opened: ` +
          (error instanceof Error ? error.message : String(error)),
      )
    }
  }

  async function create(form: FormData) {
    const [beats, beatType] = String(form.get('time')).split('/').map(Number)
    const score = newScore({
      id: newId(),
      title: String(form.get('title')).trim() || 'Untitled',
      instrument:
        INSTRUMENTS.find((name) => name === form.get('instrument')) ?? 'piano',
      key: { fifths: Number(form.get('key')), mode: 'major' },
      time: { beats: beats ?? 4, beatType: beatType ?? 4 },
      measures: Number(form.get('measures')) || 16,
    })
    await saveScore(score)
    open(score.id)
  }

  const shown = (scores ?? [])
    .filter((stored) =>
      stored.title.toLowerCase().includes(search.trim().toLowerCase()),
    )
    .toSorted((a, b) => b.updated - a.updated)

  return (
    <main className="library">
      <header>
        <h1>Gakufu</h1>
        <input
          type="search"
          aria-label="Search scores"
          placeholder="Search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <button
          className="primary"
          onClick={() => setCreating(!creating)}
          aria-expanded={creating}
        >
          New score
        </button>
        <button
          onClick={() => filePicker.current?.click()}
          title="A Gakufu file, or MusicXML from another program"
        >
          Open a file
        </button>
        <input
          ref={filePicker}
          type="file"
          accept=".gakufu,.musicxml,.xml,.mxl"
          hidden
          onChange={(event) => {
            void openFile(event.target.files?.[0])
            event.target.value = ''
          }}
        />
        <button onClick={() => setReading(!reading)} aria-expanded={reading}>
          Import PDF
        </button>
        <button popoverTarget="options" aria-label="Options" title="Options">
          <Icon name="sliders" />
        </button>
      </header>
      <Options />
      {reading && <ImportPdf onImported={props.onImported} />}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {creating && (
        <form className="form" action={create}>
          <label>
            Title
            <input name="title" autoFocus />
          </label>
          <label>
            Instrument
            <select name="instrument" defaultValue="piano">
              <option value="piano">Piano</option>
              <option value="recorder">Recorder</option>
              <option value="guitar">Guitar</option>
            </select>
          </label>
          <label>
            Key
            <select name="key" defaultValue="0">
              {KEYS.map((name, index) => (
                <option key={name} value={index - 7}>
                  {name} major
                </option>
              ))}
            </select>
          </label>
          <label>
            Time
            <select name="time" defaultValue="4/4">
              {TIMES.map((time) => (
                <option key={time}>{time}</option>
              ))}
            </select>
          </label>
          <label>
            Measures
            <input name="measures" type="number" min="1" defaultValue="16" />
          </label>
          <button type="submit" className="primary">
            Create
          </button>
        </form>
      )}
      <ul>
        {shown.map((stored) => (
          <li key={stored.id}>
            <a href={`#/score/${encodeURIComponent(stored.id)}`}>
              <span className="title">{stored.title}</span>
              <span className="detail">
                {stored.score.parts.map((part) => part.instrument).join(', ')}
                {' · '}
                {stored.score.measures.length} measures
                {' · '}
                {new Date(stored.updated).toLocaleDateString()}
              </span>
            </a>
            <button
              onClick={async () => {
                if (deleting !== stored.id) return setDeleting(stored.id)
                await deleteScore(stored.id)
                setScores(await listScores())
              }}
              onBlur={() => setDeleting(undefined)}
            >
              {deleting === stored.id ? 'Really delete?' : 'Delete'}
            </button>
          </li>
        ))}
      </ul>
      {scores && shown.length === 0 && <p>No score matches.</p>}
    </main>
  )
}
