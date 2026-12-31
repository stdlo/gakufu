// Files on this computer that are known by their SHA-256, under Node.

import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { pipeline } from 'node:stream/promises'

export async function sha256Of(path: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

// Whether the file is there and is the one with this SHA-256: one whose
// download was cut short, or that was damaged since, is not.
export async function isWhole(path: string, sha256: string): Promise<boolean> {
  const isThere = await stat(path).then(
    (found) => found.isFile(),
    () => false,
  )
  return isThere && (await sha256Of(path)) === sha256
}

// Downloads a file unless it is there whole. It is written aside first, so that
// a download that is stopped leaves none that looks whole.
export async function fetchWhole(
  { from, sha256 }: { from: string; sha256: string },
  path: string,
): Promise<void> {
  if (await isWhole(path, sha256)) return
  const response = await fetch(from)
  if (!response.ok) throw new Error(`${from} answered ${response.status}.`)
  const unfinished = `${path}.part`
  await mkdir(dirname(path), { recursive: true })
  await writeFile(unfinished, new Uint8Array(await response.arrayBuffer()))
  if (!(await isWhole(unfinished, sha256))) {
    await rm(unfinished)
    throw new Error(`${from} is not the file its SHA-256 was written down for.`)
  }
  await rename(unfinished, path)
}
