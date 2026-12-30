// A score or a song sealed in the browser before it goes to a place, which
// holds what it cannot read: its Gakufu file, compressed, under AES-GCM with a
// fresh nonce. What is sealed is bound to the score's id, to the revision it is
// stored as, and to whether it is the score or the word that it was deleted, so
// a place cannot hand out one score for another, an earlier revision for the
// latest, or a deletion nobody made.

import { utf8 } from './bytes.ts'

export type Bound = { id: string; rev: number; kind: 'score' | 'deleted' }

// Thrown for bytes that were not sealed with this key as what they are
// handed out as.
export class SealError extends Error {}

const NONCE_BYTES = 12

function boundTo({ id, rev, kind }: Bound): Uint8Array<ArrayBuffer> {
  return utf8(['gakufu-1', kind, rev, id].join('\n'))
}

async function through(
  bytes: Uint8Array<ArrayBuffer>,
  transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(transform)
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function seal(
  key: CryptoKey,
  bound: Bound,
  file: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES))
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: boundTo(bound) },
    key,
    await through(utf8(file), new CompressionStream('deflate-raw')),
  )
  return Uint8Array.from([...nonce, ...new Uint8Array(sealed)])
}

export async function unseal(
  key: CryptoKey,
  bound: Bound,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<string> {
  let opened: ArrayBuffer
  try {
    opened = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: bytes.slice(0, NONCE_BYTES),
        additionalData: boundTo(bound),
      },
      key,
      bytes.slice(NONCE_BYTES),
    )
  } catch {
    throw new SealError('Not sealed with this key as what it is said to be')
  }
  const file = await through(
    new Uint8Array(opened),
    new DecompressionStream('deflate-raw'),
  )
  return new TextDecoder().decode(file)
}
