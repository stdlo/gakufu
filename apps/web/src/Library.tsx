import {
  guitarStudy,
  jingleBells,
  odeToJoy,
  type ImportReport,
} from '@gakufu/core'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  clearDeleted,
  listingOf,
  listScores,
  restoreScore,
  storeScore,
  type Listed,
  type Stored,
} from './db.ts'
import { HelpAt } from './HelpAt.tsx'
import { ImportPdf } from './ImportPdf.tsx'
import { isKept } from './keeping.ts'
import { loadEditingWhenIdle } from './lazy.ts'
import { NewScore } from './NewScore.tsx'
import { isProjectFile, saveOpened } from './openedFile.ts'
import { Options } from './Options.tsx'
import {
  PasteTab,
  usePastedTab,
  useSentSheet,
  type Pasted,
} from './PasteTab.tsx'
import { Opener, Popover } from './Popover.tsx'
import { dropPrintRequest } from './print.ts'
import { RoundLabel } from './RoundLabel.tsx'
import { DeletedRow, ScoreRow } from './ScoreRow.tsx'
import { chooseSetting, getSettings, useSettings } from './settings.ts'
import { KANJI_BOX, KANJI_PATH } from './wordmark/kanji.ts'

// Help is read from the table of every command, which is most of the
// editor, so it is fetched after the library is shown. Until it is there,
// and where it can't be fetched, its popover says so.
function HelpWaiting({ words }: { words: string }) {
  return (
    <Popover id="help" title="Help">
      <p role="status">{words}</p>
    </Popover>
  )
}

const Help = lazy(() =>
  import('./Help.tsx').then(
    ({ Help }) => ({ default: Help }),
    () => ({
      default: () => (
        <HelpWaiting words="Help could not be fetched. Check the network, then reload the page." />
      ),
    }),
  ),
)

function open(id: string): void {
  location.hash = `#/score/${encodeURIComponent(id)}`
}

export function Library(props: {
  // Why the last score was not opened, when the library stands in for it.
  refusal: string | undefined
  onImported: (id: string, report: ImportReport) => void
}) {
  const [scores, setScores] = useState<Listed[]>()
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
        // A library opened for the first time has a sample score for each
        // instrument.
        if (stored.length === 0) {
          await storeScore(odeToJoy())
          await storeScore(jingleBells())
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

  const isListed = scores !== undefined
  useEffect(() => {
    if (isListed) loadEditingWhenIdle()
  }, [isListed])

  // Opens one score. An .mxl file may come with the .omr file made with it.
  async function openFiles(files: File[]) {
    if (files.length === 0) return
    setProblem(undefined)
    const projects = files.filter(isProjectFile)
    const [file, ...others] = files.filter((chosen) => !isProjectFile(chosen))
    if (!file) {
      return refuse('An .omr file needs its .mxl file. Choose both at once.')
    }
    if (others.length > 0 || projects.length > 1) {
      return refuse('One score at a time: a file, or an .mxl with its .omr.')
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

  async function restore({ id, title }: Listed) {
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
  const isDeletedBefore = ({ id, deleted }: Listed) =>
    deleted !== undefined && !justDeleted.includes(id)
  const sorted = (scores ?? []).toSorted((a, b) => b.updated - a.updated)
  const deletedBefore = sorted.filter(isDeletedBefore)
  const shown = sorted.filter(
    (listed) =>
      !isDeletedBefore(listed) &&
      listed.title.toLowerCase().includes(search.trim().toLowerCase()),
  )

  function deletedRow(listed: Listed, isJustNow: boolean) {
    return (
      <DeletedRow
        key={listed.id}
        title={listed.title}
        isJustNow={isJustNow}
        onUndo={() => void restore(listed)}
      />
    )
  }

  // Lists one score as it was just read. The others are left as they are,
  // which takes no longer the more scores there are. One that is no longer
  // there was deleted in another tab, or cleared since: the whole list is
  // read again, which says which.
  async function listAgain(id: string, stored: Stored | undefined) {
    if (!stored) return setScores(await listScores())
    setScores((list) =>
      list?.map((listed) => (listed.id === id ? listingOf(stored) : listed)),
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
                ? 'Gakufu, in Latin letters'
                : 'Gakufu, in Japanese'
            }
            onClick={() =>
              chooseSetting('wordmark', wordmark === '楽譜' ? 'Gakufu' : '楽譜')
            }
          >
            {/* Both forms take their room, so that the name is as wide in
                one as in the other and nothing beside it moves. */}
            <span aria-hidden={wordmark === '楽譜'}>Gakufu</span>
            <svg
              viewBox={KANJI_BOX}
              role="img"
              aria-label="楽譜"
              aria-hidden={wordmark !== '楽譜'}
            >
              <path d={KANJI_PATH} />
            </svg>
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
        <div className="bring-in">
          <button onClick={() => filePicker.current?.click()}>
            Open a file
          </button>
          <HelpAt topic="files" />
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
        </div>
        <Opener popover="options">Options</Opener>
        <Opener popover="help">Help</Opener>
      </header>
      <RoundLabel />
      <Popover id="new-score" title="New score" {...refusing('new-score')}>
        <NewScore onMade={open} />
      </Popover>
      <Popover
        id="import-pdf"
        title="Import PDF"
        isWide
        help={<HelpAt topic="pdf" />}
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
        help={<HelpAt topic="tab" />}
        {...refusing('paste-tab')}
      >
        <PasteTab key={number} pasted={pasted} onImported={props.onImported} />
      </Popover>
      <Options {...refusing('options')} />
      <Suspense fallback={<HelpWaiting words="Fetching Help." />}>
        <Help />
      </Suspense>
      {refusalIn(undefined)}
      <ul className="rows">
        {shown.map((listed) =>
          listed.deleted !== undefined ? (
            deletedRow(listed, true)
          ) : (
            <ScoreRow
              key={listed.id}
              listed={listed}
              onChanged={() => listScores().then(setScores)}
              onRead={(stored) => listAgain(listed.id, stored)}
              onDeleted={async () => {
                forgetProblem()
                setJustDeleted((all) => [...all, listed.id])
                setScores(await listScores())
              }}
            />
          ),
        )}
      </ul>
      {scores && shown.length === 0 && (
        <p className="empty">
          {search.trim() ? 'No score matches.' : 'No scores yet.'}
        </p>
      )}
      {deletedBefore.length > 0 && (
        <section className="deleted" aria-labelledby="deleted">
          <h2 id="deleted">Deleted</h2>
          <p>Each can be put back for two days.</p>
          <ul className="rows">
            {deletedBefore.map((listed) => deletedRow(listed, false))}
          </ul>
        </section>
      )}
      {isAtRisk && (
        <p className="at-risk">
          Only in this browser. Save a copy. <HelpAt topic="keeping" />
        </p>
      )}
    </main>
  )
}
