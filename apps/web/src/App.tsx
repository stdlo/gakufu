import {
  isScoreLink,
  scoreFromLink,
  ScoreLinkError,
  type ImportReport,
  type Score,
} from '@gakufu/core'
import { useEffect, useState } from 'react'
import { autosave } from './autosave.ts'
import { findLike, loadScore } from './db.ts'
import { fileName } from './download.ts'
import { openScore, VIEW } from './editor.ts'
import { EditorScreen } from './EditorScreen.tsx'
import { Library } from './Library.tsx'
import { closePlayback } from './playback.ts'
import type { Shared } from './SharedBar.tsx'
import { closeSource, openSource } from './source.ts'
import { setEditor } from './store.ts'

const IN_LIBRARY = '#/score/'

// The address's fragment, when it names a score of the library or holds one
// itself.
function scoreAddress(): string | undefined {
  const { hash } = location
  return hash.startsWith(IN_LIBRARY) || isScoreLink(hash) ? hash : undefined
}

// The score an address is for, or nothing when the library no longer has it.
async function scoreAt(
  address: string,
): Promise<{ score: Score; shared?: Shared } | undefined> {
  if (!isScoreLink(address)) {
    return loadScore(decodeURIComponent(address.slice(IN_LIBRARY.length)))
  }
  const linked = scoreFromLink(address)
  const score = { ...linked, title: fileName(linked.title) }
  // A library that can't be read keeps nobody from seeing the score.
  const alreadyThere = await findLike(score).catch(() => undefined)
  return { score, shared: { alreadyThere } }
}

export function App() {
  const [address, setAddress] = useState(scoreAddress)
  const [opened, setOpened] = useState<{
    address: string
    id: string
    // Only a score that was opened from a link has this.
    shared: Shared | undefined
  }>()
  // Why the last link was not opened, which the library says.
  const [linkProblem, setLinkProblem] = useState<string>()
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
    async function open(from: string) {
      const found = await scoreAt(from)
      setLinkProblem(undefined)
      if (!found) {
        location.hash = '#/'
        return
      }
      const { score, shared } = found
      if (!shared) await openSource(score.id)
      if (cancelled) return
      // A score from a link is for viewing until it is kept, and so has
      // nothing to save.
      const editor = openScore(score)
      setEditor(shared ? { ...editor, mode: VIEW } : editor)
      if (!shared) stopSaving = autosave()
      setOpened({ address: from, id: score.id, shared })
    }
    open(address).catch((error: unknown) => {
      if (!(error instanceof ScoreLinkError)) throw error
      if (cancelled) return
      setLinkProblem(error.message)
      location.replace('#/')
    })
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
        linkProblem={linkProblem}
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
      shared={opened.shared}
      report={imported?.id === opened.id ? imported.report : undefined}
      onReportClosed={() => setImported(undefined)}
    />
  )
}
