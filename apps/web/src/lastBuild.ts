// Which build this browser ran before the one it runs now.

// What a build is told from another by: when its commit was made, in seconds,
// and the last commit up to it that brought a change to the list of what
// changed.
export type Build = { at: number; lastChange: string }

// The newest build that ran here, the earlier one that its changes are
// counted from, if any ran, and whether the list was opened since it ran.
export type Ran = { newest: Build; since?: Build; isOpened: boolean }

// What ran here once a build does. A build that brought no change is told from
// the one before it by nothing on the list, so what was new stays new. A build
// older than the newest is no news, and leaves what is kept for when the newer
// one is back.
export function afterRunning(build: Build, before: Ran | undefined): Ran {
  if (!before) return { newest: build, isOpened: false }
  if (build.at <= before.newest.at) return before
  if (build.lastChange === before.newest.lastChange) {
    return { ...before, newest: build }
  }
  return { newest: build, since: before.newest, isOpened: false }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isBuild(value: unknown): value is Build {
  return (
    isObject(value) &&
    typeof value.at === 'number' &&
    typeof value.lastChange === 'string'
  )
}

// Reads what the browser has kept, or nothing where that is of another shape.
export function readRan(value: unknown): Ran | undefined {
  if (!isObject(value) || !isBuild(value.newest)) return undefined
  return {
    newest: value.newest,
    ...(isBuild(value.since) && { since: value.since }),
    isOpened: value.isOpened === true,
  }
}
