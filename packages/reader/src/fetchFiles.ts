// For the build, under Node: the reader's files on this computer, each
// large one downloaded once and checked against its SHA-256 every time.

import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { COPIES, DOWNLOADS, type Download } from './files.ts'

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

// What is still to be downloaded.
export async function downloadsLacking(): Promise<Download[]> {
  const there = await Promise.all(
    DOWNLOADS.map(({ name }) => isFile(kept(name))),
  )
  return DOWNLOADS.filter((_, index) => !there[index])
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
    downloaded.push({ name: download.name, path: await fetched(download) })
  }
  return [...copied, ...downloaded]
}

async function sha256Of(path: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

async function isFile(path: string): Promise<boolean> {
  return stat(path).then(
    (found) => found.isFile(),
    () => false,
  )
}

async function fetched(download: Download): Promise<string> {
  const path = kept(download.name)
  if (!(await isFile(path))) {
    const response = await fetch(download.from)
    if (!response.ok) {
      throw new Error(`${download.from} answered ${response.status}.`)
    }
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, new Uint8Array(await response.arrayBuffer()))
  }
  if ((await sha256Of(path)) !== download.sha256) {
    await rm(path)
    throw new Error(
      `${download.from} is not the file its SHA-256 was written down for.`,
    )
  }
  return path
}
