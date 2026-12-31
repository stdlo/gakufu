// The newer builds of the app: how one is noticed, looked for, and shown.

import { useSyncExternalStore } from 'react'
import { saveNow } from './autosave.ts'
import { keepFont } from './looks.ts'
import { getSettings } from './settings.ts'

// How a look for a newer build that a person asked for goes on, or ended: with
// none there, with no network, with no answer, or with one that didn't load.
export type Finding =
  | 'looking'
  | 'loading'
  | 'newest'
  | 'offline'
  | 'unanswered'
  | 'notLoaded'

export const FINDING_WORDS: Record<Finding, string> = {
  looking: 'Looking.',
  loading: 'Loading a newer one.',
  newest: 'This is the newest.',
  offline: 'No network.',
  unanswered: 'No answer. Check the network.',
  notLoaded: 'The newer one didn’t load. Check the network.',
}

export const NEWER_IS_READY = 'A newer Gakufu is ready.'

type Update = {
  // Whether a newer build is ready to be shown.
  isReady: boolean
  // Whether the notice of it was put off, until a person next looks for one.
  isPutOff: boolean
  // Whether the reload was asked for and the open score could not be stored
  // first.
  isRefused: boolean
  // Whether one can be looked for: only where the browser keeps the app.
  canLook: boolean
}

let update: Update = {
  isReady: false,
  isPutOff: false,
  isRefused: false,
  canLook: false,
}
const listeners = new Set<() => void>()

function change(changed: Partial<Update>): void {
  update = { ...update, ...changed }
  for (const listener of listeners) listener()
}

// What keeps the app in this browser, once it does.
let registration: ServiceWorkerRegistration | undefined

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
      change({ isReady: true })
    } else {
      keepFont(getSettings().look)
    }
    hadWorker = true
  })
  void serviceWorker.register('./sw.js').then((registered) => {
    registration = registered
    change({ canLook: true })
    // A browser asks for a newer build only when a page loads, so a tab
    // left open asks again each time it is looked at. Offline, the
    // question fails and the next look asks again.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        registered.update().catch(() => undefined)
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
    () => change({ isRefused: true }),
  )
}

export function putOff(): void {
  change({ isPutOff: true })
}

export function isNewerReady(): boolean {
  return update.isReady
}

// Whether a service worker that is on its way has taken over, once that is
// settled. One that can't be installed never does.
function hasTakenOver(worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    function settle() {
      if (worker.state === 'activated') resolve(true)
      if (worker.state === 'redundant') resolve(false)
    }
    worker.addEventListener('statechange', settle)
    settle()
  })
}

// Looks for a newer build now, for whoever doesn't wait for the app to, and
// tells how that goes. One that is found is ready once it is here, and one that
// was ready already is offered again.
export async function lookForNewer(
  tell: (finding: Finding) => void,
): Promise<void> {
  if (update.isReady) {
    change({ isPutOff: false })
    return
  }
  if (!registration) return
  if (!navigator.onLine) {
    tell('offline')
    return
  }
  tell('looking')
  // On a first visit the worker on its way is this build's own.
  const isFirst = registration.active === null
  try {
    await registration.update()
  } catch {
    tell('unanswered')
    return
  }
  const coming = registration.installing ?? registration.waiting
  if (!coming || isFirst) {
    tell('newest')
    return
  }
  tell('loading')
  if (await hasTakenOver(coming)) change({ isReady: true })
  else tell('notLoaded')
}

// Asks the service worker of the newer build where its list of what changed
// is. That of a build from before it could be asked never answers.
export function newerChangelog(): Promise<string> {
  const { port1, port2 } = new MessageChannel()
  return new Promise((resolve) => {
    port1.onmessage = ({ data }) => resolve(data)
    registration?.active?.postMessage('changelog', [port2])
  })
}

// How a newer build stands, and the reload that shows it.
export function useUpdate(): Update & { reload: () => void } {
  return { ...useSyncExternalStore(subscribe, () => update), reload }
}
