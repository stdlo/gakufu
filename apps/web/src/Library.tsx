import { sampleScores, type ImportReport } from '@gakufu/core'
import type { Told } from '@gakufu/song'
import { useEffect, useRef, useState } from 'react'
import { CUT_SHORT, wasCutShort } from './cutShort.ts'
import { clearDeleted, storeScore } from './db.ts'
import { openHeld, readHeld, type Held } from './held.ts'
import { Help, useHelpEntries, useHelpKeys } from './HelpPopover.tsx'
import { ImportPdf } from './ImportPdf.tsx'
import { isKept } from './keeping.ts'
import { loadEditingWhenIdle, loadIssueCounts } from './lazy.ts'
import { LibraryHeader } from './LibraryHeader.tsx'
import { useRowKeys } from './libraryKeys.ts'
import { NewList, NewListOpener } from './Lists.tsx'
import { NewScore } from './NewScore.tsx'
import { isProjectFile, saveOpened } from './openedFile.ts'
import { bringInFolder } from './openedFolder.ts'
import { useAtPlace } from './Place.tsx'
import { onSynced, useSyncProblem } from './place.ts'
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
import { SourceLink } from './SourceLink.tsx'
import { PartAsScore, usePartAsScore } from './PartAsScore.tsx'
import { PullSign } from './PullSign.tsx'
import { chooseSetting, getSettings } from './settings.ts'
import { Shelf } from './Shelf.tsx'

function openScore(id: string): void {
  location.hash = `#/score/${encodeURIComponent(id)}`
}

export function Library(props: {
  // Why the last score was not opened, when the library stands in for it.
  refusal: string | undefined
  onImported: (id: string, report: ImportReport) => void
  // A song was read from a sheet, and what that left out of it.
  onSongRead: (id: string, told: Told[]) => void
}) {
  const [held, setHeld] = useState<Held>()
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
  // What Help holds, once it is fetched.
  const partAsScore = usePartAsScore()
  const filePicker = useRef<HTMLInputElement>(null)
  const syncProblem = useSyncProblem()
  const listAll = () => readHeld().then(setHeld)
  // Until a place has kept a score, the library is this browser's alone.
  const atPlace = useAtPlace()
  // What syncing with a place brought is listed as it comes.
  useEffect(() => onSynced(() => void listAll()), [])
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

  const { Entries, fetchEntries } = useHelpEntries(refuse)
  const refusingHelp = refusing('help')
  useHelpKeys()
  useRowKeys()

  useEffect(() => {
    void isKept().then((kept) => setAtRisk(!kept))
  }, [])

  useEffect(() => {
    void wasCutShort().then((isCut) => {
      if (isCut) refuse(CUT_SHORT)
    })
  }, [])

  useEffect(() => {
    clearDeleted()
      .then(openHeld)
      .then(async (stored) => {
        if (getSettings().samples === 'given') return setHeld(stored)
        // A library opened for the first time has a sample score for each
        // instrument.
        if (stored.scores.length === 0) {
          for (const sample of sampleScores()) await storeScore(sample)
        }
        chooseSetting('samples', 'given')
        await listAll()
      })
      .catch((error: unknown) =>
        refuse(
          'The library could not be opened. ' +
            (error instanceof Error ? error.message : String(error)),
        ),
      )
  }, [])

  const isListed = held !== undefined
  useEffect(() => {
    if (isListed) loadEditingWhenIdle()
  }, [isListed])

  useEffect(() => {
    const uncounted = (held?.scores ?? []).filter(
      ({ issues }) => issues === 'uncounted',
    )
    if (uncounted.length === 0) return
    void loadIssueCounts()
      .then(({ countIssues }) => countIssues(uncounted.map(({ id }) => id)))
      .then((isAnyCounted) => (isAnyCounted ? listAll() : undefined))
      // The rows only don't say how many there are.
      .catch(() => undefined)
  }, [held])

  function choose(what: 'files' | 'folder') {
    const picker = filePicker.current
    if (!picker) return
    picker.webkitdirectory = what === 'folder'
    picker.click()
  }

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
      const opened = await saveOpened(file, projects[0])
      if ('told' in opened) props.onSongRead(opened.id, opened.told)
      else if (opened.report) props.onImported(opened.id, opened.report)
      else openScore(opened.id)
    } catch (error) {
      refuse(
        `${file.name} could not be opened. ` +
          (error instanceof Error ? error.message : String(error)),
      )
    }
  }

  async function openFolder(files: File[]) {
    if (files.length === 0) return
    setProblem(undefined)
    try {
      const told = await bringInFolder(files)
      if (told.length > 0) refuse(told.join(' '))
      else document.getElementById('import')?.hidePopover()
    } catch (error) {
      refuse(
        'The folder could not be opened. ' +
          (error instanceof Error ? error.message : String(error)),
      )
    }
    await listAll()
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

  // The sample scores that are not in the library, as in one that was begun
  // before a sample was added to the app: “New score” has them.
  const lacking = held
    ? sampleScores().filter(
        ({ id }) =>
          !held.scores.some((listed) => listed.id === id && !listed.deleted),
      )
    : []

  return (
    <main className="library" data-help="library">
      <LibraryHeader
        hasOrder={(held?.scores.length ?? 0) > 1}
        search={search}
        onSearch={(text) => {
          forgetProblem()
          setSearch(text)
        }}
      />
      <PullSign />
      {/* No `accept`: Safari on a phone lets only the endings it knows be
          chosen, and .gakufu is not one. What a file is, is read from what is
          in it. */}
      <input
        ref={filePicker}
        type="file"
        multiple
        hidden
        onChange={({ target }) => {
          const files = [...(target.files ?? [])]
          void (target.webkitdirectory ? openFolder(files) : openFiles(files))
          target.value = ''
        }}
      />
      <RoundLabel>
        <SourceLink />
      </RoundLabel>
      <Popover id="new-score" title="New score" {...refusing('new-score')}>
        <NewScore samples={lacking} onMade={openScore} />
      </Popover>
      <Popover id="import" title="Import" {...refusing('import')}>
        <button onClick={() => choose('files')}>Open a file</button>
        <button onClick={() => choose('folder')}>Open a folder</button>
        <Opener popover="import-pdf">Import PDF</Opener>
        <Opener popover="paste-tab">Paste a tab</Opener>
      </Popover>
      <Popover
        id="new-list"
        title="New list"
        about="lists"
        {...refusing('new-list')}
      >
        <NewList onRefused={refuse} />
      </Popover>
      <Popover
        id="import-pdf"
        title="Import PDF"
        isWide
        standsUnder="import"
        about="pdf"
        {...refusing('import-pdf')}
      >
        <ImportPdf
          onImported={props.onImported}
          onChooseFiles={() => choose('files')}
        />
      </Popover>
      <Popover
        id="paste-tab"
        title="Paste a tab"
        isWide
        standsUnder="import"
        about="files"
        {...refusing('paste-tab')}
      >
        <PasteTab
          key={number}
          pasted={pasted}
          onImported={props.onImported}
          onSongRead={props.onSongRead}
        />
      </Popover>
      <PartAsScore open={partAsScore.open} onMade={openScore} />
      <Options
        ways={
          <Opener popover="help" className="tool">
            Help
          </Opener>
        }
        {...refusing('options')}
      />
      <Help
        Entries={Entries}
        {...refusingHelp}
        onOpen={() => {
          refusingHelp.onOpen()
          fetchEntries()
        }}
      />
      {refusalIn(undefined)}
      {held && (
        <Shelf
          held={held}
          search={search}
          atPlace={atPlace}
          onHeld={setHeld}
          onTakePart={(score, instrument) =>
            partAsScore.ask({
              score,
              part: 0,
              ...(instrument && { instrument }),
            })
          }
          onImported={props.onImported}
          onSongRead={props.onSongRead}
          onDeleted={forgetProblem}
          onRefused={refuse}
        />
      )}
      <footer>
        {isAtRisk && !atPlace.isUsed && (
          <p className="at-risk">Only in this browser. Save a copy.</p>
        )}
        {syncProblem && (
          <p className="at-risk" role="status">
            {syncProblem}
          </p>
        )}
        {held && held.scores.length > 0 && <NewListOpener />}
      </footer>
    </main>
  )
}
