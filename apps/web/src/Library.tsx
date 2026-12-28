import {
  guitarStudy,
  importMidi,
  importMuseScore,
  importMusicXml,
  isMidi,
  isMscx,
  isMscz,
  newScore,
  odeToJoy,
  readMscz,
  readMxl,
  scoreFromFile,
  type ImportReport,
  type Score,
} from '@gakufu/core'
import { readPages } from '@gakufu/omr-file'
import { useEffect, useRef, useState } from 'react'
import {
  listScores,
  newId,
  restoreScore,
  storeScore,
  saveScore,
  saveSource,
  type Deleted,
  type Stored,
} from './db.ts'
import { Icon } from './icons.tsx'
import { ImportPdf } from './ImportPdf.tsx'
import { INSTRUMENTS } from './instrument.ts'
import { isKept } from './keeping.ts'
import { Options } from './Options.tsx'
import { PasteTab, usePastedTab } from './PasteTab.tsx'
import { dropPrintRequest } from './print.ts'
import { DeletedRow, ScoreRow } from './ScoreRow.tsx'
import { chooseSetting, getSettings, useSettings } from './settings.ts'
import { KANJI_BOX, KANJI_PATH } from './wordmark/kanji.ts'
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

// What a chosen file holds: a Gakufu file is JSON, a MIDI file starts
// with "MThd", and MusicXML and MuseScore's files are XML, or a zip
// archive with the XML inside, which starts with "PK".
function readScore(bytes: Uint8Array): {
  score: Score
  // Only a score from another program has this.
  report?: ImportReport
  // Only a score from MusicXML has this.
  musicXml?: string
} {
  if (isMidi(bytes)) return importMidi(bytes, newId())
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (zipped && isMscz(bytes)) return importMuseScore(readMscz(bytes), newId())
  const text = zipped ? readMxl(bytes) : new TextDecoder().decode(bytes)
  const start = text.trimStart()
  if (!zipped && start.startsWith('{')) {
    return { score: scoreFromFile(text, newId()) }
  }
  if (start.startsWith('%PDF')) {
    throw new Error('Press "Import PDF" to see how to turn it into a score.')
  }
  if (!start.startsWith('<')) {
    throw new Error('It is not a Gakufu, MusicXML, MuseScore, or MIDI file.')
  }
  if (isMscx(text)) return importMuseScore({ mscx: text }, newId())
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
  // The scores deleted since the library was opened, which can be put back.
  const [deleted, setDeleted] = useState<Deleted[]>([])
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [reading, setReading] = useState(false)
  // What the panel for a tab opens with, while it is open.
  const [tab, setTab] = useState<string>()
  const [problem, setProblem] = useState<string>()
  // Whether the browser may clear the library by itself, once it has said.
  const [isAtRisk, setAtRisk] = useState(false)
  const filePicker = useRef<HTMLInputElement>(null)
  const { wordmark } = useSettings()
  // A score that was to be printed and never opened is not printed the
  // next time it is opened.
  useEffect(dropPrintRequest, [])
  usePastedTab(setTab)

  useEffect(() => {
    void isKept().then((kept) => setAtRisk(!kept))
  }, [])

  useEffect(() => {
    listScores()
      .then(async (stored) => {
        if (getSettings().samples === 'given') return setScores(stored)
        // A library opened for the first time has the two sample scores.
        if (stored.length === 0) {
          await storeScore(odeToJoy())
          await storeScore(guitarStudy())
        }
        chooseSetting('samples', 'given')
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

  async function restore(gone: Deleted) {
    try {
      await restoreScore(gone)
      const stored = await listScores()
      setDeleted((all) => all.filter((one) => one !== gone))
      setScores(stored)
    } catch (error) {
      setProblem(
        `“${gone.stored.title}” could not be put back. ` +
          (error instanceof Error ? error.message : String(error)),
      )
    }
  }

  function keepDeleted(gone: Deleted) {
    setDeleted((all) => [...all, gone])
    setScores((all) => all?.filter(({ id }) => id !== gone.stored.id))
  }

  // A deleted score keeps its place, where it can be put back.
  const rows: { stored: Stored; gone?: Deleted }[] = [
    ...(scores ?? []).map((stored) => ({ stored })),
    ...deleted.map((gone) => ({ stored: gone.stored, gone })),
  ]
  const shown = rows
    .filter(({ stored }) =>
      stored.title.toLowerCase().includes(search.trim().toLowerCase()),
    )
    .toSorted((a, b) => b.stored.updated - a.stored.updated)

  return (
    <main className="library">
      <header>
        <h1>
          <button
            className="wordmark"
            lang={wordmark === '楽譜' ? 'ja' : undefined}
            title={
              wordmark === '楽譜'
                ? 'Gakufu, sheet music. Click for Latin letters.'
                : 'Click for the name in Japanese.'
            }
            onClick={() =>
              chooseSetting('wordmark', wordmark === '楽譜' ? 'Gakufu' : '楽譜')
            }
          >
            {wordmark === '楽譜' ? (
              <svg viewBox={KANJI_BOX} role="img" aria-label="楽譜">
                <path d={KANJI_PATH} />
              </svg>
            ) : (
              wordmark
            )}
          </button>
        </h1>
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
          title="A Gakufu file, a MuseScore or MIDI file, MusicXML from another program, or the .mxl and .omr files made from a PDF"
        >
          Open a file
        </button>
        <input
          ref={filePicker}
          type="file"
          accept=".gakufu,.musicxml,.xml,.mxl,.mscz,.mscx,.mid,.midi,.omr"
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
        <button
          onClick={() => setTab(tab === undefined ? '' : undefined)}
          aria-expanded={tab !== undefined}
        >
          Paste a tab
        </button>
        <button popoverTarget="options" aria-label="Options" title="Options">
          <Icon name="sliders" />
        </button>
      </header>
      <aside className="sticker" aria-label="This copy of Gakufu">
        <svg viewBox={KANJI_BOX} aria-hidden="true">
          <path d={KANJI_PATH} />
        </svg>
        <span>Gakufu sheet music</span>
        <span>Piano · recorder · guitar</span>
        <span>Pressing {__BUILD__}</span>
      </aside>
      <Options />
      {reading && (
        <ImportPdf
          onImported={props.onImported}
          onChooseFiles={() => filePicker.current?.click()}
        />
      )}
      {tab !== undefined && (
        <PasteTab key={tab} text={tab} onImported={props.onImported} />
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
              {INSTRUMENTS.map((instrument) => (
                <option key={instrument}>{instrument}</option>
              ))}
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
        {shown.map(({ stored, gone }) =>
          gone ? (
            <DeletedRow
              key={stored.id}
              title={stored.title}
              onUndo={() => void restore(gone)}
            />
          ) : (
            <ScoreRow
              key={stored.id}
              stored={stored}
              onChanged={() => listScores().then(setScores)}
              onDeleted={keepDeleted}
            />
          ),
        )}
      </ul>
      {scores && shown.length === 0 && (
        <p>
          {search.trim()
            ? 'No score matches.'
            : 'No scores yet. Start one with “New score”, or open a file.'}
        </p>
      )}
      {isAtRisk && (
        <p className="at-risk">
          These scores are only in this browser, which may delete them. Safari
          does when Gakufu is not opened for seven days of use, but not when it
          is opened from the Home Screen. "Save a copy", in a score's menu,
          makes a file to keep.
        </p>
      )}
    </main>
  )
}
