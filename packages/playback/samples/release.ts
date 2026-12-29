// Where the build fetches the recordings: a release of this project's own
// repository holds a copy of each, so that a build of the sounds depends on
// no other project's.

import { extname } from 'node:path'
import type { PinnedFile } from './sets.ts'

const RELEASE = 'https://github.com/stdlo/gakufu/releases/download/sounds-1/'

// A release has no folders, and GitHub changes some characters of a name,
// so each recording is named there by its SHA-256.
export function releaseAddress({ sha256, path }: PinnedFile): string {
  return `${RELEASE}${sha256}${extname(path)}`
}
