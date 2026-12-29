import { isScoreLink, LinkError, type ImportReport } from '@gakufu/core'
import { useEffect, useState } from 'react'
import { loadScore, type Named } from './db.ts'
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
// is like it.
type Open = {
  address: string
  id: string
  linked?: { alreadyThere: Named | undefined }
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
  // What the last import dropped or changed, shown once on its score.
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
    // fetched.
    const fetched = loadEditing().catch(() => undefined)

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
      const editing = await fetched
      if (!editing) {
        refuse(
          `“${title}” was not opened: the editor could not be fetched. ` +
            'Check the network, or reload the page, then open it again.',
        )
        return
      }
      try {
        await start(editing)
      } catch {
        refuse(
          `“${title}” was not opened: the page could not make it ready. ` +
            'Reload the page, then open it again.',
        )
        return
      }
      if (closing.signal.aborted) return
      setRefusal(undefined)
      setOpened({ ...open, Screen: editing.EditorScreen })
    }

    async function openFromLibrary(from: string) {
      const id = decodeURIComponent(from.slice(IN_LIBRARY.length))
      const stored = await loadScore(id).catch(() => 'unread' as const)
      if (stored === 'unread') {
        refuse(
          'The score was not opened: the browser could not read it from ' +
            'its storage. Reload the page, then open it again.',
        )
        return
      }
      if (!stored) {
        if (!closing.signal.aborted) location.hash = '#/'
        return
      }
      await show(
        stored.title,
        (editing) => editing.edit(stored, closing.signal),
        { address: from, id },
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

  if (!address) {
    return (
      <Library
        refusal={refusal}
        onImported={(scoreId, report) => {
          setImported({ id: scoreId, report })
          location.hash = `#/score/${encodeURIComponent(scoreId)}`
        }}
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
      onReportClosed={() => setImported(undefined)}
    />
  )
}
