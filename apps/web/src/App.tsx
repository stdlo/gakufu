import {
  isScoreLink,
  LinkError,
  measureNumbers,
  type ImportReport,
} from '@gakufu/core'
import { useEffect, useState } from 'react'
import {
  loadReport,
  loadScore,
  saveReport,
  type KeptReport,
  type Named,
} from './db.ts'
import { Library } from './Library.tsx'
import { loadEditing } from './lazy.ts'
import { Opening } from './Opening.tsx'
import { openLink } from './sharing.ts'

type Editing = Awaited<ReturnType<typeof loadEditing>>

const IN_LIBRARY = '#/score/'

// The address's fragment, when it names a score of the library or holds one
// itself.
function scoreAddress(): string | undefined {
  const { hash } = location
  return hash.startsWith(IN_LIBRARY) || isScoreLink(hash) ? hash : undefined
}

// A score that is open, and for one from a link what the library has that
// is like it. A score of the library that was imported has the import's report.
type Open = {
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
  // The score that is open, and the screen that shows it.
  const [opened, setOpened] = useState<
    Open & { Screen: Editing['EditorScreen'] }
  >()
  // The title of the score that is being opened, once it is read.
  const [opening, setOpening] = useState<{ address: string; title: string }>()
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
    const closing = new AbortController()
    // A score is no less stored, or in its link, when the editor can't be
    // fetched: the library then says why it was not.
    const fetched = loadEditing().then(
      (editing) => ({ editing }),
      (error: unknown) => ({
        refusal: error instanceof Error ? error.message : String(error),
      }),
    )

    // Back to the library, which says why the score was not opened.
    function refuse(why: string) {
      if (closing.signal.aborted) return
      setRefusal(why)
      location.hash = '#/'
    }

    // Shows a score that was read, once the editor is fetched and `start`
    // has made the score the open one. Until then its title stands for it.
    async function show(
      title: string,
      start: (editing: Editing) => Promise<void>,
      open: Open,
    ) {
      if (closing.signal.aborted) return
      setOpening({ address: open.address, title })
      const part = await fetched
      if ('refusal' in part) {
        refuse(part.refusal)
        return
      }
      const { editing } = part
      try {
        await start(editing)
      } catch {
        refuse(`“${title}” didn’t open. Reload the page, then open it again.`)
        return
      }
      if (closing.signal.aborted) return
      setRefusal(undefined)
      setOpened({ ...open, Screen: editing.EditorScreen })
    }

    async function openFromLibrary(from: string) {
      const id = decodeURIComponent(from.slice(IN_LIBRARY.length))
      const read = await Promise.all([loadScore(id), loadReport(id)]).catch(
        () => 'unread' as const,
      )
      if (read === 'unread') {
        refuse('The score couldn’t be read from storage. Reload the page.')
        return
      }
      const [stored, report] = read
      if (!stored) {
        if (!closing.signal.aborted) location.hash = '#/'
        return
      }
      await show(
        stored.title,
        (editing) => editing.edit(stored, closing.signal),
        { address: from, id, ...(report && { report }) },
      )
    }

    // A score from a link has no pages, and nothing of it is saved.
    async function openFromLink(link: string) {
      const linked = await openLink(link).catch((error: unknown) => {
        if (!(error instanceof LinkError)) throw error
        return error
      })
      if (linked instanceof LinkError) {
        if (closing.signal.aborted) return
        setRefusal(linked.message)
        location.replace('#/')
        return
      }
      const { score, alreadyThere } = linked
      await show(
        score.title,
        (editing) => editing.view(score, closing.signal),
        { address: link, id: score.id, linked: { alreadyThere } },
      )
    }

    if (isScoreLink(address)) void openFromLink(address)
    else void openFromLibrary(address)
    return () => {
      closing.abort()
      setOpened(undefined)
      setOpening(undefined)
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
  if (opened?.address !== address) {
    return (
      <Opening
        title={opening?.address === address ? opening.title : undefined}
      />
    )
  }
  return (
    <opened.Screen
      linked={opened.linked}
      report={imported?.id === opened.id ? imported.report : undefined}
      keptReport={opened.report}
      onReportClosed={() => setImported(undefined)}
    />
  )
}
