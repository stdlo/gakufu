// What is sealed in the browser before it goes to a place, which holds what
// it cannot read: under AES-GCM with a fresh nonce. A score or a song is its
// Gakufu file, compressed, and is bound to its id, to the revision it is
// stored as, and to whether it is the score or the word that it was deleted,
// so a place cannot hand out one score for another, an earlier revision for
// the latest, or a deletion nobody made.

import { utf8 } from './bytes.ts'

// What a sealed text is: a score, the word that one was deleted, or the name
// of whom an invite code is for, whose id is the code's hash.
export type Bound = {
  id: string
  rev: number
  kind: 'score' | 'deleted' | 'name'
}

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

// Seals bytes, bound to `as`, which says what they are and must be given
// again to open them.
export async function sealBytes(
  key: CryptoKey,
  as: Uint8Array<ArrayBuffer>,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES))
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: as },
    key,
    bytes,
  )
  const whole = new Uint8Array(NONCE_BYTES + sealed.byteLength)
  whole.set(nonce)
  whole.set(new Uint8Array(sealed), NONCE_BYTES)
  return whole
}

export async function unsealBytes(
  key: CryptoKey,
  as: Uint8Array<ArrayBuffer>,
  sealed: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const nonce = sealed.slice(0, NONCE_BYTES)
  try {
    const opened = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: as },
      key,
      sealed.slice(NONCE_BYTES),
    )
    return new Uint8Array(opened)
  } catch {
    throw new SealError('Not sealed with this key as what it is said to be')
  }
}

export async function seal(
  key: CryptoKey,
  bound: Bound,
  file: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const packed = await through(utf8(file), new CompressionStream('deflate-raw'))
  return sealBytes(key, boundTo(bound), packed)
}

export async function unseal(
  key: CryptoKey,
  bound: Bound,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const opened = await unsealBytes(key, boundTo(bound), bytes)
  const file = await through(opened, new DecompressionStream('deflate-raw'))
  return new TextDecoder().decode(file)
}
