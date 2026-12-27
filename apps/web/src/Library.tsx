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
import { readPages } from '@gakufu/omr-file'
import { useEffect, useRef, useState } from 'react'
import {
  deleteScore,
  listScores,
  newId,
  saveScore,
  saveSource,
  type Stored,
} from './db.ts'
import { Icon } from './icons.tsx'
import { ImportPdf } from './ImportPdf.tsx'
import { Options } from './Options.tsx'
import { tiedToPages } from './source.ts'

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

const MEGABYTE = 1024 * 1024
// The largest files opened. A long score is well under a megabyte, and a
// page's image in an .omr file somewhat over one at most.
const MOST_SCORE_BYTES = 20 * MEGABYTE
const MOST_PAGES_BYTES = 500 * MEGABYTE

async function readBytes(file: File, most: number): Promise<Uint8Array> {
  if (file.size > most) throw new Error('The file is too large.')
  return new Uint8Array(await file.arrayBuffer())
}

// What a chosen file holds: a Gakufu file is JSON, a compressed
// MusicXML file is a zip archive, which starts with "PK", and MusicXML
// is XML.
function readScore(bytes: Uint8Array): {
  score: Score
  // Only a score from MusicXML has these.
  report?: ImportReport
  musicXml?: string
} {
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b
  const text = zipped ? readMxl(bytes) : new TextDecoder().decode(bytes)
  const start = text.trimStart()
  if (!zipped && start.startsWith('{')) {
    return { score: scoreFromFile(text, newId()) }
  }
  if (start.startsWith('%PDF')) {
    throw new Error('Press "Import PDF" to see how to turn it into a score.')
  }
  if (!start.startsWith('<')) {
    throw new Error('It is neither a Gakufu file nor MusicXML.')
  }
  return { ...importMusicXml(text, newId()), musicXml: text }
}

// Audiveris's project file, which holds the pages a score was read from.
function isProjectFile(file: File): boolean {
  return /\.omr$/i.test(file.name)
}

// Saves the score in `file`, and with a project file the pages beside it.
async function saveOpened(file: File, project: File | undefined) {
  const { score, report, musicXml } = readScore(
    await readBytes(file, MOST_SCORE_BYTES),
  )
  const fallback = file.name.replace(/\.[^.]+$/, '')
  const titled = score.title.trim() ? score : { ...score, title: fallback }
  if (!project) {
    await saveScore(titled)
    return { id: titled.id, report }
  }
  if (!musicXml) {
    throw new Error('An .omr file goes with the .mxl file made with it.')
  }
  const { images, layout } = await readPages(
    await readBytes(project, MOST_PAGES_BYTES),
    musicXml,
  )
  // The pages first: they are what may not fit in the browser's storage.
  await saveSource({
    id: titled.id,
    pages: images.map(
      (image) => new Blob([new Uint8Array(image)], { type: 'image/png' }),
    ),
    layout,
  })
  await saveScore(tiedToPages(titled))
  return { id: titled.id, report }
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

  // Opens one score. An .mxl file may come with the .omr file made with it.
  async function openFiles(files: File[]) {
    if (files.length === 0) return
    setProblem(undefined)
    const projects = files.filter(isProjectFile)
    const [file, ...others] = files.filter((chosen) => !isProjectFile(chosen))
    if (!file) {
      return setProblem(
        'An .omr file holds only the pages. Its .mxl file, which holds the ' +
          'music, is needed too: choose both at once.',
      )
    }
    if (others.length > 0 || projects.length > 1) {
      return setProblem(
        'Open one score at a time: one file, or an .mxl file and its .omr ' +
          'file.',
      )
    }
    try {
      const { id, report } = await saveOpened(file, projects[0])
      if (report) props.onImported(id, report)
      else open(id)
    } catch (error) {
      setProblem(
        `${file.name} could not be opened: ` +
          (error instanceof Error ? error.message : String(error)),
      )
    }
  }

  // Files may be dropped anywhere on the page, where the browser would
  // otherwise leave the app to show or download them.
  useEffect(() => {
    const allow = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
    }
    const drop = (event: DragEvent) => {
      const files = [...(event.dataTransfer?.files ?? [])]
      if (files.length === 0) return
      event.preventDefault()
      void openFiles(files)
    }
    window.addEventListener('dragover', allow)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', allow)
      window.removeEventListener('drop', drop)
    }
  })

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
          title="A Gakufu file, MusicXML from another program, or the .mxl and .omr files made from a PDF"
        >
          Open a file
        </button>
        <input
          ref={filePicker}
          type="file"
          accept=".gakufu,.musicxml,.xml,.mxl,.omr"
          multiple
          hidden
          onChange={(event) => {
            void openFiles([...(event.target.files ?? [])])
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
      {reading && (
        <ImportPdf
          onImported={props.onImported}
          onChooseFiles={() => filePicker.current?.click()}
        />
      )}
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
