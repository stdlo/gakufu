import { isScoreLink, LinkError, type ImportReport } from '@gakufu/core'
import { useEffect, useState } from 'react'
import { autosave } from './autosave.ts'
import { loadScore, type Named } from './db.ts'
import { openScore } from './editor.ts'
import { EditorScreen } from './EditorScreen.tsx'
import { Library } from './Library.tsx'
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
// is like it.
type Opened = {
  address: string
  id: string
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
    let stopSaving: (() => void) | undefined
    let cancelled = false

    async function openFromLibrary(from: string) {
      const id = decodeURIComponent(from.slice(IN_LIBRARY.length))
      const stored = await loadScore(id)
      if (!stored) {
        location.hash = '#/'
        return
      }
      await openSource(id)
      if (cancelled) return
      openEditor(openScore(stored.score))
      stopSaving = autosave()
      show({ address: from, id })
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
      stopSaving?.()
      closeSource()
      setOpened(undefined)
      setEditor(undefined)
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
    <EditorScreen
      linked={opened.linked}
      report={imported?.id === opened.id ? imported.report : undefined}
      onReportClosed={() => setImported(undefined)}
    />
  )
}
