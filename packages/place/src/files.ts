// The app's side of a person's files at a place: what is too large for a
// score, as the pages of a book. A file is cut into parts, each sealed by
// itself, so that a part is a request and can be opened without the others.

import { sha256, sha256Hex, toBase64Url, utf8 } from './bytes.ts'
import {
  bytesOf,
  isRecord,
  PlaceError,
  PlaceLies,
  refusal,
  signerFor,
  unlessRefused,
} from './client.ts'
import { FILE_PART_BYTES, type FileHeld } from './contract.ts'
import type { Identity } from './identity.ts'
import { sealBytes, SealError, unsealBytes } from './sealing.ts'

// A file as a score names it: its id, and how many bytes it has, by which a
// device knows its parts without asking, and that none is missing.
export type FileName = { id: string; bytes: number }

export type Files = {
  // Stores a file, or the parts of it that the place does not have, and tells
  // `sent` after each how many of its bytes are there. A file that no score
  // names within a month is dropped.
  put(file: Blob, sent?: (bytes: number) => void): Promise<FileName>
  // A file, or its bytes from `from` up to `to`, for which only the parts
  // that hold those are fetched. It is nothing where the place does not have
  // them.
  read(name: FileName, from?: number, to?: number): Promise<Blob | undefined>
  // Takes a file away at once, and resolves with whether it is gone: one that
  // a score still names, or named before its last ten writes, stays.
  remove(id: string): Promise<boolean>
  // Whether the place has all of a file.
  isWhole(name: FileName): Promise<boolean>
  // The ids of the files that something of the person's names and the place
  // does not have whole, as after it lost some.
  lacking(): Promise<string[]>
}

// How long the place has for one part, in milliseconds: enough for a phone
// that sends 300 kilobits a second.
const PART_WITHIN = 120_000

function partsOf(bytes: number): number {
  return Math.max(1, Math.ceil(bytes / FILE_PART_BYTES))
}

// What a part is sealed as: which it is, of how many, of which file.
function boundTo(id: string, part: number, parts: number) {
  return utf8(['gakufu-1', 'file', id, part, parts].join('\n'))
}

async function partOf(
  file: Blob,
  part: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const from = (part - 1) * FILE_PART_BYTES
  return new Uint8Array(
    await file.slice(from, from + FILE_PART_BYTES).arrayBuffer(),
  )
}

// The id of a file: the same for the same bytes on each of a person's
// devices, and one that tells nobody else which bytes they are. A plain hash
// would: a place could look for those of files it knows. So the hash is
// encrypted with the person's key, under a nonce made of the hash itself, and
// only a hash of what that gives leaves the device.
async function idOf(sealing: CryptoKey, file: Blob): Promise<string> {
  const hashes: string[] = []
  for (let part = 1; part <= partsOf(file.size); part += 1) {
    hashes.push(await sha256Hex(await partOf(file, part)))
  }
  const hash = await sha256(utf8(hashes.join('\n')))
  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: hash.slice(0, 12),
      additionalData: utf8('gakufu-1\nfile id'),
    },
    sealing,
    hash,
  )
  const id = await sha256(new Uint8Array(encrypted))
  return toBase64Url(id.slice(0, 16))
}

function heldOf(value: unknown): FileHeld {
  if (
    !isRecord(value) ||
    typeof value.parts !== 'number' ||
    !Array.isArray(value.held) ||
    !value.held.every((part) => typeof part === 'number')
  ) {
    throw new PlaceLies('Not how much of a file there is')
  }
  return { parts: value.parts, held: value.held }
}

function lackingOf(value: unknown): string[] {
  if (
    !isRecord(value) ||
    !Array.isArray(value.lacking) ||
    !value.lacking.every((id) => typeof id === 'string')
  ) {
    throw new PlaceLies('Not which files are lacking')
  }
  return value.lacking
}

// A person's files at the place at `address`. `stopped` ends what is being
// asked, and lets nothing more be.
export function filesOf(
  address: string,
  identity: Identity,
  stopped?: AbortSignal,
): Files {
  const signed = signerFor(address, identity, stopped)
  const { sealing } = identity
  const fileAt = (id: string) => `/v1/files/${id}`

  // The parts of a file that the place has already.
  function heldAt(id: string): Promise<number[]> {
    return signed({ method: 'GET', path: fileAt(id) }, async (response) => {
      if (response.ok) {
        return heldOf(await response.json().catch(() => undefined)).held
      }
      const refused = await refusal(response)
      if (!(refused instanceof PlaceError)) throw refused
      if (refused.reason === 'noFile') return []
      if (refused.status !== 404) throw refused
      // A place from before there were files knows of no such request.
      throw new PlaceError('The place keeps no files', 404, 'noFiles')
    })
  }

  // The bytes of one part, or nothing where the place does not have it.
  function partAt(
    { id, bytes }: FileName,
    part: number,
  ): Promise<Uint8Array<ArrayBuffer> | undefined> {
    return signed(
      {
        method: 'GET',
        path: `${fileAt(id)}?part=${part}`,
        within: PART_WITHIN,
      },
      async (response) => {
        if (response.status === 404) return undefined
        if (!response.ok) throw await refusal(response)
        const sealed = await bytesOf(response)
        try {
          const as = boundTo(id, part, partsOf(bytes))
          return await unsealBytes(sealing, as, sealed)
        } catch (error) {
          if (error instanceof SealError) throw new PlaceLies(error.message)
          throw error
        }
      },
    )
  }

  return {
    async isWhole({ id, bytes }) {
      return (await heldAt(id)).length === partsOf(bytes)
    },

    async put(file, sent) {
      const id = await idOf(sealing, file)
      const parts = partsOf(file.size)
      const held = new Set(await heldAt(id))
      for (let part = 1; part <= parts; part += 1) {
        if (!held.has(part)) {
          const body = await sealBytes(
            sealing,
            boundTo(id, part, parts),
            await partOf(file, part),
          )
          const sha256 = await sha256Hex(body)
          const query = `part=${part}&of=${parts}&sha256=${sha256}`
          await signed(
            {
              method: 'PUT',
              path: `${fileAt(id)}?${query}`,
              body,
              sha256,
              within: PART_WITHIN,
            },
            unlessRefused(async () => undefined),
          )
        }
        sent?.(Math.min(part * FILE_PART_BYTES, file.size))
      }
      return { id, bytes: file.size }
    },

    async read(name, from = 0, to = name.bytes) {
      const first = Math.floor(from / FILE_PART_BYTES)
      const read: Uint8Array<ArrayBuffer>[] = []
      for (let part = first + 1; part <= partsOf(to); part += 1) {
        const opened = await partAt(name, part)
        if (!opened) return undefined
        read.push(opened)
      }
      const start = first * FILE_PART_BYTES
      return new Blob(read).slice(from - start, to - start)
    },

    remove: (id) =>
      signed({ method: 'DELETE', path: fileAt(id) }, async (response) => {
        if (response.status === 409) return false
        if (!response.ok) throw await refusal(response)
        return true
      }),

    lacking: () =>
      signed({ method: 'GET', path: '/v1/files' }, async (response) => {
        // A place from before there were files has none to lack.
        if (response.status === 404) return []
        if (!response.ok) throw await refusal(response)
        return lackingOf(await response.json().catch(() => undefined))
      }),
  }
}
