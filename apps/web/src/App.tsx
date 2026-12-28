import { type ImportReport } from '@gakufu/core'
import { useEffect, useState } from 'react'
import { autosave } from './autosave.ts'
import { loadScore } from './db.ts'
import { openScore } from './editor.ts'
import { EditorScreen } from './EditorScreen.tsx'
import { Library } from './Library.tsx'
import { closePlayback } from './playback.ts'
import { closeSource, openSource } from './source.ts'
import { setEditor } from './store.ts'

function openId(): string | undefined {
  return location.hash.startsWith('#/score/')
    ? decodeURIComponent(location.hash.slice('#/score/'.length))
    : undefined
}

export function App() {
  const [id, setId] = useState(openId)
  const [ready, setReady] = useState<string>()
  // What the last import dropped or changed, shown once on its score.
  const [imported, setImported] = useState<{
    id: string
    report: ImportReport
  }>()

  useEffect(() => {
    const onHash = () => setId(openId())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (!id) return
    let stopSaving: (() => void) | undefined
    let cancelled = false
    void loadScore(id).then(async (stored) => {
      if (!stored) {
        location.hash = '#/'
        return
      }
      await openSource(id)
      if (cancelled) return
      setEditor(openScore(stored.score))
      stopSaving = autosave()
      setReady(id)
    })
    return () => {
      cancelled = true
      closePlayback()
      stopSaving?.()
      closeSource()
      setReady(undefined)
      setEditor(undefined)
    }
  }, [id])

  if (!id) {
    return (
      <Library
        onImported={(scoreId, report) => {
          setImported({ id: scoreId, report })
          location.hash = `#/score/${encodeURIComponent(scoreId)}`
        }}
      />
    )
  }
  if (ready !== id) return null
  return (
    <EditorScreen
      report={imported?.id === id ? imported.report : undefined}
      onReportClosed={() => setImported(undefined)}
    />
  )
}
