// A folder as where the Node program keeps the bytes of files, each part
// under a name of the place's own making.

import { randomUUID } from 'node:crypto'
import {
  access,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { join } from 'node:path'
import { sha256Hex } from '@gakufu/place/protocol'
import type { FileStore } from './fileStore.ts'

// What is still being written has a name that ends so.
const UNFINISHED = '.new'

function isAbsent(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

// The folder at `folder`, made where it is not there. What an earlier run was
// stopped in the middle of writing is taken away.
export async function folderAt(folder: string): Promise<FileStore> {
  await mkdir(folder, { recursive: true })
  for (const name of await readdir(folder)) {
    if (name.endsWith(UNFINISHED)) await rm(join(folder, name))
  }

  function pathOf(key: string): string {
    if (!/^[0-9a-f]{32}-\d+$/.test(key)) throw new Error('Not a part’s key')
    return join(folder, key)
  }

  return {
    async put(key, body, bytes, sha256) {
      const path = pathOf(key)
      const part = new Uint8Array(await new Response(body).arrayBuffer())
      if (part.length !== bytes || (await sha256Hex(part)) !== sha256) {
        throw new Error('A part is not what was signed')
      }
      // Under its own name only once all of it is on the disk.
      const unfinished = `${path}.${randomUUID()}${UNFINISHED}`
      await writeFile(unfinished, part, { flush: true })
      await rename(unfinished, path)
    },
    async get(key) {
      try {
        return new Blob([await readFile(pathOf(key))]).stream()
      } catch (error) {
        if (isAbsent(error)) return undefined
        throw error
      }
    },
    async has(key) {
      try {
        await access(pathOf(key))
        return true
      } catch (error) {
        if (isAbsent(error)) return false
        throw error
      }
    },
    async delete(keys) {
      for (const key of keys) await rm(pathOf(key), { force: true })
    },
  }
}
