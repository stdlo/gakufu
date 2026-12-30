// What is new in the build that runs here, since the one this browser ran
// before it.

import { useSyncExternalStore } from 'react'
import { afterRunning, readRan, type Build, type Ran } from './lastBuild.ts'

const KEY = 'gakufu.build'

// Outside git, and in a clone that is cut short, the build knows nothing that
// another could be told from it by. It keeps nothing, and nothing is new.
const running: Build | undefined =
  __BUILD_DATE__ !== null && __LAST_CHANGE__ !== null
    ? { at: __BUILD_DATE__, lastChange: __LAST_CHANGE__ }
    : undefined

function load(): Ran | undefined {
  try {
    return readRan(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    // Stored text that isn't JSON is as good as nothing stored, and so is a
    // browser that blocks a site's data.
    return undefined
  }
}

function keep(ran: Ran): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(ran))
  } catch {
    // Every visit is then the first one.
  }
}

function start(build: Build): Ran | undefined {
  const ran = afterRunning(build, load())
  keep(ran)
  return ran.newest.at === build.at ? ran : undefined
}

// What ran here, unless this build is older than another that did.
const ran = running && start(running)

// The build that what is new is counted from, if any of it is.
export const newSince: Build | undefined =
  ran?.since?.lastChange === running?.lastChange ? undefined : ran?.since

let isUnseen = newSince !== undefined && ran?.isOpened === false
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Whether something is new that the list has not been opened on yet.
export function useIsUnseen(): boolean {
  return useSyncExternalStore(subscribe, () => isUnseen)
}

// Notes that the list was seen. A newer build may have run in another tab
// meanwhile, whose own changes were not.
export function seen(): void {
  const kept = load()
  if (kept && kept.newest.at === running?.at && !kept.isOpened) {
    keep({ ...kept, isOpened: true })
  }
  isUnseen = false
  for (const listener of listeners) listener()
}
