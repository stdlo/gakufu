import { type ImportReport } from '@gakufu/core'
import { useEffect, useState } from 'react'
import { loadScore, saveScore } from './db.ts'
import { openScore } from './editor.ts'
import { EditorScreen } from './EditorScreen.tsx'
import { Library } from './Library.tsx'
import { stopPlayback } from './playback.ts'
import { getEditor, onChange, setEditor } from './store.ts'

const SAVE_DELAY = 400

function openId(): string | undefined {
  return location.hash.startsWith('#/score/')
    ? decodeURIComponent(location.hash.slice('#/score/'.length))
    : undefined
}

// Saves the open score shortly after each change, and at once when the
// page is hidden, so no work is lost.
function autosave(): () => void {
  let saved = getEditor().score
  let timer: number | undefined
  const save = () => {
    window.clearTimeout(timer)
    const { score } = getEditor()
    if (score === saved) return
    saved = score
    void saveScore(score)
  }
  const stop = onChange(() => {
    window.clearTimeout(timer)
    timer = window.setTimeout(save, SAVE_DELAY)
  })
  window.addEventListener('pagehide', save)
  return () => {
    stop()
    window.removeEventListener('pagehide', save)
    save()
  }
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
    void loadScore(id).then((stored) => {
      if (cancelled) return
      if (!stored) {
        location.hash = '#/'
        return
      }
      setEditor(openScore(stored.score))
      stopSaving = autosave()
      setReady(id)
    })
    return () => {
      cancelled = true
      stopPlayback()
      stopSaving?.()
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
