import { isScoreLink, LinkError, type ImportReport } from '@gakufu/core'
import { useEffect, useState } from 'react'
import { loadScore, type Named } from './db.ts'
import { Library } from './Library.tsx'
import { loadEditing } from './lazy.ts'
import { openLink } from './sharing.ts'

type Editing = Awaited<ReturnType<typeof loadEditing>>

const IN_LIBRARY = '#/score/'

// The address's fragment, when it names a score of the library or holds one
// itself.
function scoreAddress(): string | undefined {
  const { hash } = location
  return hash.startsWith(IN_LIBRARY) || isScoreLink(hash) ? hash : undefined
}

// The score that is open, the screen that shows it, and for one from a link
// what the library has that is like it.
type Opened = {
  address: string
  id: string
  Screen: Editing['EditorScreen']
  linked?: { alreadyThere: Named | undefined }
}

export function App() {
  const [address, setAddress] = useState(scoreAddress)
  const [opened, setOpened] = useState<Opened>()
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

    // Back to the library, which says that the editor could not be fetched.
    function refuseWithoutEditor(title: string) {
      setRefusal(
        `“${title}” was not opened: the editor could not be fetched. Check ` +
          'the network, or reload the page, then open it again.',
      )
      location.hash = '#/'
    }

    async function openFromLibrary(from: string) {
      const id = decodeURIComponent(from.slice(IN_LIBRARY.length))
      const [stored, editing] = await Promise.all([loadScore(id), fetched])
      if (closing.signal.aborted) return
      if (!stored) {
        location.hash = '#/'
        return
      }
      if (!editing) {
        refuseWithoutEditor(stored.title)
        return
      }
      await editing.edit(stored, closing.signal)
      if (closing.signal.aborted) return
      show({ address: from, id, Screen: editing.EditorScreen })
    }

    // A score from a link has no pages, and nothing of it is saved.
    async function openFromLink(link: string) {
      try {
        const [{ score, alreadyThere }, editing] = await Promise.all([
          openLink(link),
          fetched,
        ])
        if (closing.signal.aborted) return
        if (!editing) {
          refuseWithoutEditor(score.title)
          return
        }
        await editing.view(score, closing.signal)
        if (closing.signal.aborted) return
        show({
          address: link,
          id: score.id,
          Screen: editing.EditorScreen,
          linked: { alreadyThere },
        })
      } catch (error) {
        if (!(error instanceof LinkError)) throw error
        if (closing.signal.aborted) return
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
      closing.abort()
      setOpened(undefined)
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
  if (opened?.address !== address) return null
  return (
    <opened.Screen
      linked={opened.linked}
      report={imported?.id === opened.id ? imported.report : undefined}
      onReportClosed={() => setImported(undefined)}
    />
  )
}
