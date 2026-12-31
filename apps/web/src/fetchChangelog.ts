// The list of what changed, which the build puts beside the app, to be fetched
// when it is first opened.

import address from 'virtual:changelog'
import type { Changelog } from './changelog.ts'
import { newerChangelog } from './updates.ts'

async function fetchFrom(address: string): Promise<Changelog> {
  const response = await fetch(address)
  if (!response.ok) throw new Error(`The server said ${response.status}.`)
  return response.json()
}

let fetching: Promise<Changelog> | undefined

// The list of this build, fetched once. A fetch that failed is made again the
// next time it is asked for.
export function fetchChangelog(): Promise<Changelog> {
  fetching ??= fetchFrom(address).catch((error: unknown) => {
    fetching = undefined
    throw error
  })
  return fetching
}

// The list of the newer build that is ready.
export async function fetchNewerChangelog(): Promise<Changelog> {
  return fetchFrom(await newerChangelog())
}
