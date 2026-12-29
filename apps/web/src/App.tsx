import {
  isScoreLink,
  LinkError,
  measureNumbers,
  type ImportReport,
} from '@gakufu/core'
import { useEffect, useState } from 'react'
import { autosave } from './autosave.ts'
import {
  listScores,
  loadList,
  loadReport,
  loadScore,
  saveReport,
  type KeptReport,
  type Named,
} from './db.ts'
import { openScore } from './editor.ts'
import { EditorScreen } from './EditorScreen.tsx'
import { Library } from './Library.tsx'
import type { ReadIn } from './ListBar.tsx'
import { ListPage } from './ListPage.tsx'
import { listAddress, listedAt, placeOf, scoresOf } from './lists.ts'
import { setReading } from './modes.ts'
import { closePlayback } from './playback.ts'
import { openLink } from './sharing.ts'
import { closeSource, openSource } from './source.ts'
import { openEditor, setEditor, setUnkeptEditor } from './store.ts'

const IN_LIBRARY = '#/score/'

// The address's fragment, when it names a score of the library, alone or
// read in a list, or holds one itself.
function scoreAddress(): string | undefined {
  const { hash } = location
  const isOfLibrary =
    hash.startsWith(IN_LIBRARY) || listedAt(hash)?.score !== undefined
  return isOfLibrary || isScoreLink(hash) ? hash : undefined
}

// The list whose own page the address's fragment names.
function listPage(): string | undefined {
  const listed = listedAt(location.hash)
  return listed?.score === undefined ? listed?.list : undefined
}

// The score that is open, and for one from a link what the library has that
// is like it. A score of the library that was imported has the import's
// report, and one read in a list has the list.
type Opened = {
  address: string
  id: string
  report?: KeptReport
  linked?: { alreadyThere: Named | undefined }
  list?: ReadIn
}

// The list a score is read in and the score's place there, or nothing when
// the list is gone or no longer has the score.
async function readIn(
  list: string,
  score: string,
): Promise<ReadIn | undefined> {
  const [stored, library] = await Promise.all([loadList(list), listScores()])
  const place = stored && placeOf(scoresOf(stored, library), score)
  return place && { id: list, name: stored.name, place }
}

// Keeps what an import left out or changed with the score it made.
async function keepReport(id: string, report: ImportReport): Promise<void> {
  const stored = await loadScore(id)
  if (!stored || report.items.length === 0) return
  const numbers = measureNumbers(stored.score.measures)
  await saveReport({ ...report, id, numbers })
}

export function App() {
  const [address, setAddress] = useState(scoreAddress)
  const [list, setList] = useState(listPage)
  const [opened, setOpened] = useState<Opened>()
  // Why the last score was not opened, which the library says.
  const [refusal, setRefusal] = useState<string>()
  // What the last import dropped or changed, shown in a bar over its score
  // until that is closed.
  const [imported, setImported] = useState<{
    id: string
    report: ImportReport
  }>()

  useEffect(() => {
    const onHash = () => {
      setAddress(scoreAddress())
      setList(listPage())
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (!address) return
    let stopSaving: (() => void) | undefined
    let cancelled = false

    // A score read in a list opens for reading, and one alone for viewing.
    async function openFromLibrary(from: string, id: string, list?: ReadIn) {
      const stored = await loadScore(id)
      if (!stored) {
        location.hash = '#/'
        return
      }
      const [report] = await Promise.all([loadReport(id), openSource(id)])
      if (cancelled) return
      openEditor(setReading(openScore(stored.score), list !== undefined))
      stopSaving = autosave()
      show({
        address: from,
        id,
        ...(report && { report }),
        ...(list && { list }),
      })
    }

    // A list that no longer has the score, as when it was deleted, shows
    // its own page, and one that is gone the library.
    async function openFromList(from: string, list: string, score: string) {
      const found = await readIn(list, score)
      if (cancelled) return
      if (found) return openFromLibrary(from, score, found)
      location.replace(listAddress(list))
    }

    // A score from a link has no pages, and nothing of it is saved.
    async function openFromLink(link: string) {
      try {
        const { score, alreadyThere } = await openLink(link)
        if (cancelled) return
        setUnkeptEditor(openScore(score))
        show({ address: link, id: score.id, linked: { alreadyThere } })
      } catch (error) {
        if (!(error instanceof LinkError)) throw error
        if (cancelled) return
        setRefusal(error.message)
        location.replace('#/')
      }
    }

    function show(next: Opened) {
      setRefusal(undefined)
      setOpened(next)
    }

    const listed = listedAt(address)
    if (isScoreLink(address)) void openFromLink(address)
    else if (listed?.score)
      void openFromList(address, listed.list, listed.score)
    else {
      const id = decodeURIComponent(address.slice(IN_LIBRARY.length))
      void openFromLibrary(address, id)
    }
    return () => {
      cancelled = true
      closePlayback()
      stopSaving?.()
      closeSource()
      setOpened(undefined)
      setEditor(undefined)
    }
  }, [address])

  // A score whose report can't be stored is opened all the same.
  async function openImported(id: string, report: ImportReport) {
    setImported({ id, report })
    await keepReport(id, report).catch(() => undefined)
    location.hash = `#/score/${encodeURIComponent(id)}`
  }

  if (list) return <ListPage key={list} id={list} />
  if (!address) {
    return (
      <Library
        refusal={refusal}
        onImported={(id, report) => void openImported(id, report)}
      />
    )
  }
  if (opened?.address !== address) return null
  return (
    <EditorScreen
      linked={opened.linked}
      list={opened.list}
      report={imported?.id === opened.id ? imported.report : undefined}
      keptReport={opened.report}
      onReportClosed={() => setImported(undefined)}
    />
  )
}
