import {
  isScoreLink,
  LinkError,
  measureNumbers,
  type ImportReport,
} from '@gakufu/core'
import { useEffect, useState } from 'react'
import { autosave } from './autosave.ts'
import {
  loadReport,
  loadScore,
  saveReport,
  type KeptReport,
  type Named,
} from './db.ts'
import { openScore } from './editor.ts'
import { EditorScreen } from './EditorScreen.tsx'
import { Library } from './Library.tsx'
import { holdOpen } from './place.ts'
import { closePlayback } from './playback.ts'
import { openLink } from './sharing.ts'
import { closeSource, openSource } from './source.ts'
import { openEditor, setEditor, setUnkeptEditor } from './store.ts'

const IN_LIBRARY = '#/score/'

// The address's fragment, when it names a score of the library or holds one
// itself.
function scoreAddress(): string | undefined {
  const { hash } = location
  return hash.startsWith(IN_LIBRARY) || isScoreLink(hash) ? hash : undefined
}

// The score that is open, and for one from a link what the library has that
// is like it. A score of the library that was imported has the import's report.
type Opened = {
  address: string
  id: string
  report?: KeptReport
  linked?: { alreadyThere: Named | undefined }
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
    const onHash = () => setAddress(scoreAddress())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (!address) return
    let stopSaving: (() => Promise<void>) | undefined
    let letGo: (() => void) | undefined
    let cancelled = false

    async function openFromLibrary(from: string) {
      const id = decodeURIComponent(from.slice(IN_LIBRARY.length))
      // Held before the score is read, so that a place's change to it is
      // either read here or left until the score is closed.
      letGo = await holdOpen(id)
      if (cancelled) return letGo()
      const stored = await loadScore(id)
      if (!stored) {
        location.hash = '#/'
        return
      }
      const [report] = await Promise.all([loadReport(id), openSource(id)])
      if (cancelled) return
      openEditor(openScore(stored.score))
      stopSaving = autosave()
      show({ address: from, id, ...(report && { report }) })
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

    if (isScoreLink(address)) void openFromLink(address)
    else void openFromLibrary(address)
    return () => {
      cancelled = true
      closePlayback()
      // The score stays held until its last save is stored, so that no
      // place's change comes between the two.
      void (stopSaving?.() ?? Promise.resolve()).then(letGo)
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
      report={imported?.id === opened.id ? imported.report : undefined}
      keptReport={opened.report}
      onReportClosed={() => setImported(undefined)}
    />
  )
}
