import {
  guitarStudy,
  importMidi,
  importMuseScore,
  importMusicXml,
  isMidi,
  isMscx,
  isMscz,
  LARGEST_SCORE_FILE,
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
  clearDeleted,
  listScores,
  newId,
  restoreScore,
  storeScore,
  saveScore,
  saveSource,
  type Stored,
} from './db.ts'
import { ImportPdf } from './ImportPdf.tsx'
import { isKept } from './keeping.ts'
import { NewScore } from './NewScore.tsx'
import { Options } from './Options.tsx'
import {
  PasteTab,
  usePastedTab,
  useSentSheet,
  type Pasted,
} from './PasteTab.tsx'
import { Opener, Popover } from './Popover.tsx'
import { dropPrintRequest } from './print.ts'
import { DeletedRow, ScoreRow } from './ScoreRow.tsx'
import { chooseSetting, getSettings, useSettings } from './settings.ts'
import { KANJI_BOX, KANJI_PATH } from './wordmark/kanji.ts'
import { tiedToPages } from './source.ts'

function open(id: string): void {
  location.hash = `#/score/${encodeURIComponent(id)}`
}

const MEGABYTE = 1024 * 1024
// The most of an .omr file that is opened. A page's image in one is somewhat
// over a megabyte at most.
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
    throw new Error('Press “Import PDF” to see how to turn it into a score.')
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
    await readBytes(file, LARGEST_SCORE_FILE),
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
  // Why the last score was not opened, when the library stands in for it.
  refusal: string | undefined
  onImported: (id: string, report: ImportReport) => void
}) {
  const [scores, setScores] = useState<Stored[]>()
  // The scores deleted since the library was opened.
  const [justDeleted, setJustDeleted] = useState<string[]>([])
  const [search, setSearch] = useState('')
  // The tab last pasted on the page or sent to it, which its form opens with.
  // Each has a number, so that the form is made anew for it.
  const [{ pasted, number }, setPasted] = useState<{
    pasted: Pasted
    number: number
  }>({ pasted: { text: '' }, number: 0 })
  // Why something was not done, and the popover that was open then, if one
  // was: that is where it is said, as the page is under it.
  const [problem, setProblem] = useState<
    { why: string; popover?: string } | undefined
  >(props.refusal ? { why: props.refusal } : undefined)
  // Whether the browser may clear the library by itself, once it has said.
  const [isAtRisk, setAtRisk] = useState(false)
  const filePicker = useRef<HTMLInputElement>(null)
  const { wordmark } = useSettings()
  // A score that was to be printed and never opened is not printed the
  // next time it is opened.
  useEffect(dropPrintRequest, [])
  function openPasted(pasted: Pasted) {
    setPasted((last) => ({ pasted, number: last.number + 1 }))
    document.getElementById('paste-tab')?.showPopover()
  }
  usePastedTab((text) => openPasted({ text }))
  useSentSheet(openPasted, refuse)
  // Why a file was not opened is no longer news once something else is done.
  const forgetProblem = () => setProblem(undefined)

  function refuse(why: string) {
    const popover = document.querySelector('.popover:popover-open')?.id
    setProblem({ why, popover })
  }

  function refusalIn(popover: string | undefined) {
    if (!problem || problem.popover !== popover) return undefined
    return (
      <div className="refusal">
        <p className="problem" role="alert">
          {problem.why}
        </p>
        {!popover && <button onClick={forgetProblem}>Close</button>}
      </div>
    )
  }

  // What a popover has besides its own: why a file chosen or dropped while
  // it was open was not opened, until it is opened again or closed.
  const refusing = (id: string) => ({
    refusal: refusalIn(id),
    onOpen: forgetProblem,
    onClose: () => setProblem((now) => (now?.popover === id ? undefined : now)),
  })

  useEffect(() => {
    void isKept().then((kept) => setAtRisk(!kept))
  }, [])

  useEffect(() => {
    clearDeleted()
      .then(listScores)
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
        refuse(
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
      return refuse(
        'An .omr file holds only the pages. Its .mxl file, which holds the ' +
          'music, is needed too: choose both at once.',
      )
    }
    if (others.length > 0 || projects.length > 1) {
      return refuse(
        'Open one score at a time: one file, or an .mxl file and its .omr ' +
          'file.',
      )
    }
    try {
      const { id, report } = await saveOpened(file, projects[0])
      if (report) props.onImported(id, report)
      else open(id)
    } catch (error) {
      refuse(
        `${file.name} could not be opened. ` +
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

  async function restore({ id, title }: Stored) {
    try {
      const isThere = await restoreScore(id)
      setScores(await listScores())
      if (!isThere) refuse(`“${title}” is no longer kept.`)
    } catch (error) {
      refuse(
        `“${title}” could not be put back. ` +
          (error instanceof Error ? error.message : String(error)),
      )
    }
  }

  // One deleted just now says so where it was, whether or not it was found
  // by searching. The others are listed after the scores.
  const isDeletedBefore = ({ id, deleted }: Stored) =>
    deleted !== undefined && !justDeleted.includes(id)
  const sorted = (scores ?? []).toSorted((a, b) => b.updated - a.updated)
  const deletedBefore = sorted.filter(isDeletedBefore)
  const shown = sorted.filter(
    (stored) =>
      !isDeletedBefore(stored) &&
      stored.title.toLowerCase().includes(search.trim().toLowerCase()),
  )

  function deletedRow(stored: Stored, isJustNow: boolean) {
    return (
      <DeletedRow
        key={stored.id}
        title={stored.title}
        isJustNow={isJustNow}
        onUndo={() => void restore(stored)}
      />
    )
  }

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
          onChange={(event) => {
            forgetProblem()
            setSearch(event.target.value)
          }}
        />
        <Opener popover="new-score" className="primary">
          New score
        </Opener>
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
        <Opener popover="import-pdf">Import PDF</Opener>
        <Opener popover="paste-tab">Paste a tab</Opener>
        <Opener popover="options">Options</Opener>
      </header>
      <aside className="sticker" aria-label="This copy of Gakufu">
        <svg viewBox={KANJI_BOX} aria-hidden="true">
          <path d={KANJI_PATH} />
        </svg>
        <span>Gakufu sheet music</span>
        <span>Piano, recorder, guitar</span>
        <span>Pressing {__BUILD__}</span>
      </aside>
      <Popover id="new-score" title="New score" {...refusing('new-score')}>
        <NewScore onMade={open} />
      </Popover>
      <Popover
        id="import-pdf"
        title="Import PDF"
        isWide
        {...refusing('import-pdf')}
      >
        <ImportPdf
          onImported={props.onImported}
          onChooseFiles={() => filePicker.current?.click()}
        />
      </Popover>
      <Popover
        id="paste-tab"
        title="Paste a tab"
        isWide
        {...refusing('paste-tab')}
      >
        <PasteTab key={number} pasted={pasted} onImported={props.onImported} />
      </Popover>
      <Options {...refusing('options')} />
      {refusalIn(undefined)}
      <ul className="rows">
        {shown.map((stored) =>
          stored.deleted !== undefined ? (
            deletedRow(stored, true)
          ) : (
            <ScoreRow
              key={stored.id}
              stored={stored}
              onChanged={() => listScores().then(setScores)}
              onDeleted={async () => {
                forgetProblem()
                setJustDeleted((all) => [...all, stored.id])
                setScores(await listScores())
              }}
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
      {deletedBefore.length > 0 && (
        <section className="deleted" aria-labelledby="deleted">
          <h2 id="deleted">Deleted</h2>
          <p>Each can be put back for two days.</p>
          <ul className="rows">
            {deletedBefore.map((stored) => deletedRow(stored, false))}
          </ul>
        </section>
      )}
      {isAtRisk && (
        <p className="at-risk">
          These scores are only in this browser, which may delete them. Safari
          does when Gakufu is not opened for seven days of use, but not when it
          is opened from the Home Screen. “Save a copy”, in a score’s menu,
          makes a file to keep.
        </p>
      )}
    </main>
  )
}
