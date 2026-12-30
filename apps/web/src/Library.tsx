import { sampleScores, type ImportReport } from '@gakufu/core'
import type { Told } from '@gakufu/song'
import { useEffect, useRef, useState, type ComponentType } from 'react'
import { flushSync } from 'react-dom'
import { PagesRow } from './book/PagesRow.tsx'
import { CUT_SHORT, wasCutShort } from './cutShort.ts'
import {
  clearDeleted,
  deleteForGood,
  listLists,
  listScores,
  restoreScore,
  storeScore,
  type Listed,
  type Stored,
} from './db.ts'
import {
  AllDeletedRow,
  DeletedRow,
  forGoodId,
  useQuestions,
} from './DeletedRow.tsx'
import { Help, type HelpEntriesProps } from './HelpPopover.tsx'
import { ImportPdf } from './ImportPdf.tsx'
import { isKept } from './keeping.ts'
import { loadEditingWhenIdle, loadHelpEntries } from './lazy.ts'
import { Lists, NewList, NewListOpener } from './Lists.tsx'
import type { ScoreList } from './lists.ts'
import { NewScore } from './NewScore.tsx'
import { isProjectFile, saveOpened } from './openedFile.ts'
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
import { PartAsScore, usePartAsScore } from './PartAsScore.tsx'
import { ScoreRow } from './ScoreRow.tsx'
import { SongRow } from './song/SongRow.tsx'
import { chooseSetting, getSettings, useSettings } from './settings.ts'
import { isOfNotes, listingOf, markOf } from './stored.ts'
import { KANJI_BOX, KANJI_PATH } from './wordmark/kanji.ts'

function open(id: string): void {
  location.hash = `#/score/${encodeURIComponent(id)}`
}

export function Library(props: {
  // Why the last score was not opened, when the library stands in for it.
  refusal: string | undefined
  onImported: (id: string, report: ImportReport) => void
  // A song was read from a sheet, and what that left out of it.
  onSongRead: (id: string, told: Told[]) => void
}) {
  const [scores, setScores] = useState<Listed[]>()
  const [lists, setLists] = useState<ScoreList[]>([])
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
  // What Help holds, once it is fetched.
  const [HelpEntries, setHelpEntries] =
    useState<ComponentType<HelpEntriesProps>>()
  const partAsScore = usePartAsScore()
  const filePicker = useRef<HTMLInputElement>(null)
  const rows = useRef<HTMLUListElement>(null)
  const { wordmark } = useSettings()
  const syncProblem = useSyncProblem()
  // Until a place has kept a score, the library is this browser's alone.
  const atPlace = useAtPlace()
  // What syncing with a place brought is listed as it comes, the list of a
  // book's pieces too.
  useEffect(
    () =>
      onSynced(() => {
        void listScores().then(setScores)
        void listLists().then(setLists)
      }),
    [],
  )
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

  // What Help holds is most of the editor, so it is fetched when Help is
  // opened, and again each time until it has come.
  function fetchHelp() {
    if (HelpEntries) return
    loadHelpEntries().then(
      (Entries) => setHelpEntries(() => Entries),
      (error: unknown) =>
        refuse(error instanceof Error ? error.message : String(error)),
    )
  }
  const refusingHelp = refusing('help')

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
      .then(listScores)
      .then(async (stored) => {
        if (getSettings().samples === 'given') return setScores(stored)
        // A library opened for the first time has a sample score for each
        // instrument.
        if (stored.length === 0) {
          for (const sample of sampleScores()) await storeScore(sample)
        }
        chooseSetting('samples', 'given')
        setScores(await listScores())
      })
      .then(listLists)
      .then(setLists)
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
      const opened = await saveOpened(file, projects[0])
      if ('told' in opened) props.onSongRead(opened.id, opened.told)
      else if (opened.report) props.onImported(opened.id, opened.report)
      else open(opened.id)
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

  // The keyboard goes from the button that is gone with its row to the next
  // deleted score's, or to the one's before, or to the list where none is left.
  function focusAfter(asked: Listed[], left: Listed[]) {
    if (document.activeElement !== document.body) return
    const at = deletedShown.findIndex(({ id }) => id === asked.at(-1)?.id)
    const others = [
      ...deletedShown.slice(at + 1),
      ...deletedShown.slice(0, at).toReversed(),
    ]
    const next = others.find(({ id }) =>
      left.some((one) => one.id === id && one.deleted !== undefined),
    )
    const button = next && document.getElementById(forGoodId(next.id))
    ;(button ?? rows.current)?.focus()
  }

  async function forGood(asked: Listed[]) {
    try {
      await deleteForGood(asked)
      const left = await listScores()
      flushSync(() => setScores(left))
      focusAfter(asked, left)
      const kept = left.find(({ id }) => asked.some((one) => one.id === id))
      if (kept) {
        const did = kept.deleted === undefined ? 'put back' : 'changed'
        refuse(`“${kept.title}” was ${did} meanwhile.`)
      }
    } catch (error) {
      refuse(
        'Not deleted for good. ' +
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
  const wanted = search.trim().toLowerCase()
  // A song is found by its artist too, whom its row names.
  const isWanted = ({ title, song }: Listed) =>
    `${title}\n${song?.artist ?? ''}`.toLowerCase().includes(wanted)
  const shown = sorted.filter(
    (listed) => !isDeletedBefore(listed) && isWanted(listed),
  )
  // Every deleted score that has a row, in the order of the rows.
  const deletedShown = [
    ...shown.filter(({ deleted }) => deleted !== undefined),
    ...deletedBefore,
  ]
  const questionOf = useQuestions(
    deletedShown.map((listed) => `${listed.id} ${markOf(listed)}`).join(),
  )

  // The sample scores that are not in the library, as in one that was begun
  // before a sample was added to the app: “New score” has them.
  const lacking = scores
    ? sampleScores().filter(
        ({ id }) =>
          !sorted.some((listed) => listed.id === id && !listed.deleted),
      )
    : []

  const listAll = () => listScores().then(setScores)

  function deletedRow(listed: Listed, isJustNow: boolean) {
    return (
      <DeletedRow
        key={listed.id}
        title={listed.title}
        isJustNow={isJustNow}
        onUndo={() => void restore(listed)}
        forGood={{
          ...questionOf(listed.id),
          id: forGoodId(listed.id),
          onYes: () => void forGood([listed]),
        }}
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

  async function listDeleted(id: string) {
    forgetProblem()
    setJustDeleted((all) => [...all, id])
    await listAll()
  }

  function row(listed: Listed) {
    if (listed.deleted !== undefined) return deletedRow(listed, true)
    if (!isOfNotes(listed)) {
      const Row = listed.song ? SongRow : PagesRow
      return (
        <Row
          key={listed.id}
          listed={listed}
          hasPlace={atPlace.isUsed}
          isKept={atPlace.kept.get(listed.id) === markOf(listed)}
          onChanged={listAll}
          onDeleted={() => listDeleted(listed.id)}
        />
      )
    }
    return (
      <ScoreRow
        key={listed.id}
        listed={listed}
        isKept={atPlace.kept.get(listed.id) === markOf(listed)}
        onChanged={listAll}
        onRead={(stored) => listAgain(listed.id, stored)}
        onTakePart={(score, instrument) =>
          partAsScore.ask({
            score,
            part: 0,
            ...(instrument && { instrument }),
          })
        }
        onDeleted={() => listDeleted(listed.id)}
      />
    )
  }

  return (
    <main className="library" data-help="library">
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
        <Opener popover="import">Import</Opener>
        {/* No `accept`: Safari on a phone lets only the endings it knows be
            chosen, and .gakufu is not one. What a file is, is read from
            what is in it. */}
        <input
          ref={filePicker}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            void openFiles([...(event.target.files ?? [])])
            event.target.value = ''
          }}
        />
        <Opener popover="options">Options</Opener>
        <Opener popover="help">Help</Opener>
      </header>
      <RoundLabel />
      <Popover id="new-score" title="New score" {...refusing('new-score')}>
        <NewScore samples={lacking} onMade={open} />
      </Popover>
      <Popover id="import" title="Import" {...refusing('import')}>
        <button onClick={() => filePicker.current?.click()}>Open a file</button>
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
          onChooseFiles={() => filePicker.current?.click()}
        />
      </Popover>
      <Popover
        id="paste-tab"
        title="Paste a tab"
        isWide
        standsUnder="import"
        about="tab"
        {...refusing('paste-tab')}
      >
        <PasteTab
          key={number}
          pasted={pasted}
          onImported={props.onImported}
          onSongRead={props.onSongRead}
        />
      </Popover>
      <PartAsScore asked={partAsScore.asked} onMade={open} />
      <Options {...refusing('options')} />
      <Help
        Entries={HelpEntries}
        {...refusingHelp}
        onOpen={() => {
          refusingHelp.onOpen()
          fetchHelp()
        }}
      />
      {refusalIn(undefined)}
      {scores && (
        <Lists
          lists={lists}
          library={scores}
          onChanged={() => listLists().then(setLists)}
          onRefused={refuse}
        />
      )}
      <ul className="rows" ref={rows} tabIndex={-1}>
        {shown.map(row)}
      </ul>
      {scores && shown.length === 0 && (
        <p className="empty">
          {wanted ? 'No score matches.' : 'No scores yet.'}
        </p>
      )}
      {(deletedBefore.length > 0 || deletedShown.length > 1) && (
        <section className="deleted" aria-labelledby="deleted">
          <h2 id="deleted">Deleted</h2>
          <p>Each can be put back for two days.</p>
          <ul className="rows">
            {deletedBefore.map((listed) => deletedRow(listed, false))}
            {deletedShown.length > 1 && (
              <AllDeletedRow
                count={deletedShown.length}
                forGood={{
                  ...questionOf('all'),
                  onYes: () => void forGood(deletedShown),
                }}
              />
            )}
          </ul>
        </section>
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
        {lists.length === 0 && shown.length > 0 && <NewListOpener />}
      </footer>
    </main>
  )
}
