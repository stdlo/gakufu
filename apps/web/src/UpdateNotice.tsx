import { useState, useSyncExternalStore } from 'react'
import { saveNow } from './autosave.ts'
import { keepFont } from './looks.ts'
import { getSettings } from './settings.ts'

let isReady = false
// Whether the reload was asked for and the open score could not be stored
// first.
let isRefused = false
const listeners = new Set<() => void>()

function changed(): void {
  for (const listener of listeners) listener()
}

// Tells the service worker that a page of this build is open, for as long
// as it is, by a lock named after the build that is never let go. The page
// asks for parts of its build when it first needs them, and the worker
// keeps a build's files while its lock is held.
function holdBuild(): void {
  void navigator.locks.request(
    `gakufu-${__BUILD__}`,
    { mode: 'shared' },
    () => new Promise(() => {}),
  )
}

// Keeps the built app in the browser through its service worker, and
// notices when a newer build has taken over from the one this page was
// loaded from. The page keeps running the old one until it is reloaded.
export function watchForUpdates(): void {
  const { serviceWorker } = navigator
  holdBuild()
  // The worker a page gets on its first visit is not an update. Every
  // one after it is.
  let hadWorker = serviceWorker.controller !== null
  serviceWorker.addEventListener('controllerchange', () => {
    if (hadWorker) {
      isReady = true
      changed()
    } else {
      keepFont(getSettings().look)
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

// Shows the newer build. The open score's last changes are stored first,
// and when they can't be the page stays as it is.
function reload(): void {
  saveNow().then(
    () => location.reload(),
    () => {
      isRefused = true
      changed()
    },
  )
}

// Whether a newer Gakufu is ready, the reload that shows it, and whether
// that reload was refused.
export function useUpdate(): {
  isReady: boolean
  isRefused: boolean
  reload: () => void
} {
  return {
    isReady: useSyncExternalStore(subscribe, () => isReady),
    isRefused: useSyncExternalStore(subscribe, () => isRefused),
    reload,
  }
}

// Says that a newer Gakufu is ready, with the reload that shows it, and
// when the open score can't be stored first, says so.
export function UpdateNotice() {
  const update = useUpdate()
  const [isPutOff, setPutOff] = useState(false)
  if (!update.isReady || isPutOff) return null
  return (
    <p className="update" role="status">
      {update.isRefused
        ? 'Not reloaded: the score could not be saved.'
        : 'A newer Gakufu is ready.'}{' '}
      <button onClick={update.reload}>Reload</button>
      <button onClick={() => setPutOff(true)}>Later</button>
    </p>
  )
}
