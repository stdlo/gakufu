// For the build, under Node: the reader's files on this computer, each
// large one downloaded once and checked against its SHA-256 every time.

import { fileURLToPath } from 'node:url'
import { COPIES, DOWNLOADS, type Download } from './files.ts'
import { fetchWhole, isWhole } from './wholeFile.ts'

// Beside the installed packages, where a build's leftovers go, and where
// they last until the packages are installed afresh.
const KEPT = new URL(
  '../../../node_modules/.cache/gakufu-reader/',
  import.meta.url,
)

// The installed packages of this one.
export const PACKAGES = new URL('../node_modules/', import.meta.url)

// Where a downloaded file is kept.
export function kept(name: string): string {
  return fileURLToPath(new URL(name, KEPT))
}

// What is still to be downloaded, or to be downloaded again.
export async function downloadsLacking(): Promise<Download[]> {
  const areWhole = await Promise.all(
    DOWNLOADS.map(({ name, sha256 }) => isWhole(kept(name), sha256)),
  )
  return DOWNLOADS.filter((_, index) => !areWhole[index])
}

export type ReaderFile = { name: string; path: string }

// Every file the app serves under `reader/`, but the worker's own script.
export async function readerFiles(): Promise<ReaderFile[]> {
  const copied = COPIES.flatMap(({ to, from, files }) =>
    files.map((file) => ({
      name: to + file,
      path: fileURLToPath(new URL(from + file, PACKAGES)),
    })),
  )
  const downloaded: ReaderFile[] = []
  // One at a time: a release's server is asked for one file, not twelve.
  for (const download of DOWNLOADS) {
    const { name } = download
    await fetchWhole(download, kept(name))
    downloaded.push({ name, path: kept(name) })
  }
  return [...copied, ...downloaded]
}
