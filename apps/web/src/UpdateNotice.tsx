import { useState, useSyncExternalStore } from 'react'
import { saveNow } from './autosave.ts'

let isReady = false
const listeners = new Set<() => void>()

// Keeps the built app in the browser through its service worker, and
// notices when a newer build has taken over from the one this page was
// loaded from. The page keeps running the old one until it is reloaded.
export function watchForUpdates(): void {
  const { serviceWorker } = navigator
  // The worker a page gets on its first visit is not an update. Every
  // one after it is.
  let hadWorker = serviceWorker.controller !== null
  serviceWorker.addEventListener('controllerchange', () => {
    if (hadWorker) {
      isReady = true
      for (const listener of listeners) listener()
    }
    hadWorker = true
  })
  void serviceWorker.register('./sw.js').then((registration) => {
    // A browser asks for a newer build only when a page loads, so a tab
    // left open asks again each time it is looked at. Offline, the
    // question fails and the next look asks again.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        registration.update().catch(() => undefined)
      }
    })
  })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Says that a newer Gakufu is ready, with the reload that shows it. The
// open score's last changes are stored first, and when they can't be the
// page stays as it is and says so.
export function UpdateNotice() {
  const ready = useSyncExternalStore(subscribe, () => isReady)
  const [isRefused, setRefused] = useState(false)
  const [isPutOff, setPutOff] = useState(false)
  if (!ready || isPutOff) return null
  return (
    <p className="update" role="status">
      {isRefused
        ? 'The score could not be saved, so the page was not reloaded.'
        : 'A newer Gakufu is ready.'}{' '}
      <button
        onClick={() =>
          saveNow().then(
            () => location.reload(),
            () => setRefused(true),
          )
        }
      >
        Reload
      </button>
      <button onClick={() => setPutOff(true)}>Later</button>
    </p>
  )
}
