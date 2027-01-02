import { sampleScores, type ImportReport } from '@gakufu/core'
import type { Told } from '@gakufu/song'
import { useEffect, useRef, useState } from 'react'
import { useAppKey } from './appKeys.ts'
import { CUT_SHORT, wasCutShort } from './cutShort.ts'
import { clearDeleted, storeScore } from './db.ts'
import { openHeld, readHeld, type Held } from './held.ts'
import { Help, useHelpEntries, useHelpKeys } from './HelpPopover.tsx'
import { Fetched } from './Fetched.tsx'
import { useFilesDropped } from './filesDropped.ts'
import { useFilesLaunched } from './filesLaunched.ts'
import { whyNoFile } from './filesRefused.ts'
import { useIconShortcuts } from './iconShortcuts.ts'
import { ImportPdf } from './ImportPdf.tsx'
import { isKept } from './keeping.ts'
import {
  loadEditingWhenIdle,
  loadIssueCounts,
  loadReadElsewhere,
} from './lazy.ts'
import { LibraryFoot, LibraryHeader, LibraryTop } from './LibraryHeader.tsx'
import { NewScore } from './NewScore.tsx'
import { useRowKeys } from './libraryKeys.ts'
import { isOfPages, openChosen } from './openedFile.ts'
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
import { usePointer } from './pointer.ts'
import { Opener, Popover } from './Popover.tsx'
import { dropPrintRequest } from './print.ts'
import { RoundLabel } from './RoundLabel.tsx'
import { PartAsScore, usePartAsScore } from './PartAsScore.tsx'
import { ScrollBox } from './ScrollBox.tsx'
import { chooseSetting, getSettings } from './settings.ts'
import { Shelf } from './Shelf.tsx'

function openScore(id: string): void {
  location.hash = `#/score/${encodeURIComponent(id)}`
}

// A PDF, or photos of pages, that was chosen, with the number of the choice:
// each is asked about anew.
export type OfPages = { files: File[]; choice: number }

export function Library(props: {
  // Why the last score was not opened, when the library stands in for it.
  refusal: string | undefined
  // Whether the tools stand over it, where nothing is dropped on it.
  isUnderTools: boolean
  // The pages to ask about, which may have been dropped on another screen.
  ofPages: OfPages | undefined
  onPages: (files: File[]) => void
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
    const why = whyNoFile()
    if (why) return refuse(why)
    picker.webkitdirectory = what === 'folder'
    picker.click()
  }

  const { ofPages } = props
  useEffect(() => {
    if (ofPages) document.getElementById('import-pdf')?.showPopover()
  }, [ofPages])

  // A PDF, or photos of pages, is asked about before anything is done with it.
  // Any other file is opened at once.
  async function openFiles(files: File[]) {
    if (files.length === 0) return
    const why = whyNoFile()
    if (why) return refuse(why)
    setProblem(undefined)
    if (files.every(isOfPages)) return props.onPages(files)
    const opened = await openChosen(files)
    if ('refusal' in opened) refuse(opened.refusal)
    else if ('told' in opened) props.onSongRead(opened.id, opened.told)
    else if (opened.report) props.onImported(opened.id, opened.report)
    else openScore(opened.id)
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

  useFilesDropped(
    props.isUnderTools ? undefined : (files) => void openFiles(files),
  )
  useFilesLaunched((files) => void openFiles(files), refuse)
  useIconShortcuts()
  useAppKey('open', () => choose('files'))
  useRowKeys()

  // The sample scores that are not in the library, as in one that was begun
  // before a sample was added to the app: “New” has them.
  const lacking = held
    ? sampleScores().filter(
        ({ id }) =>
          !held.scores.some((listed) => listed.id === id && !listed.deleted),
      )
    : []

  const isByTouch = usePointer() === 'touch'
  const searched = {
    search,
    hasOrder: (held?.scores.length ?? 0) > 1,
    onSearch: (text: string) => {
      forgetProblem()
      setSearch(text)
    },
  }

  return (
    <main className="library" data-help="library">
      {isByTouch ? <LibraryTop /> : <LibraryHeader {...searched} />}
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
      <Popover id="new-score" title="New" {...refusing('new-score')}>
        <NewScore samples={lacking} onMade={openScore} />
      </Popover>
      <Popover id="import" title="Import" about="files" {...refusing('import')}>
        <button className="primary" onClick={() => choose('files')}>
          Choose files
        </button>
        <p className="or-folder">
          A score, a song, a PDF, or photos. Or{' '}
          <button onClick={() => choose('folder')}>open a folder</button>.
        </p>
        <Opener popover="paste-tab">Paste a tab</Opener>
      </Popover>
      <Popover
        id="import-pdf"
        title="Import"
        isWide
        standsUnder="import"
        about="pdf"
        {...refusing('import-pdf')}
      >
        {ofPages && (
          <ImportPdf
            key={ofPages.choice}
            files={ofPages.files}
            onImported={props.onImported}
          />
        )}
      </Popover>
      <Popover
        id="read-elsewhere"
        title="Read with a script"
        isWide
        isFresh
        standsUnder="import"
        about="pdf"
        {...refusing('read-elsewhere')}
      >
        <Fetched
          load={async () => {
            const ReadElsewhere = await loadReadElsewhere()
            return (
              <div className="how-to">
                <ReadElsewhere
                  onImported={props.onImported}
                  onChooseFiles={() => choose('files')}
                />
              </div>
            )
          }}
          refused={(why) => (
            <p className="problem" role="alert">
              {why}
            </p>
          )}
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
        underPdf={
          <Opener popover="read-elsewhere">A script, for lyrics too</Opener>
        }
        {...refusingHelp}
        onOpen={() => {
          refusingHelp.onOpen()
          fetchEntries()
        }}
      />
      <ScrollBox>
        <RoundLabel />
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
            <p className="at-risk">
              Only in this browser. <Opener popover="place">Sync</Opener> or
              save a copy.
            </p>
          )}
          {syncProblem && (
            <p className="at-risk" role="status">
              {syncProblem}
            </p>
          )}
        </footer>
      </ScrollBox>
      {isByTouch && <LibraryFoot {...searched} />}
    </main>
  )
}
