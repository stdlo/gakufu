// Who a person is at a place: one secret made in their browser, and the two
// keys made from it. The signing key's public half is their name at a place,
// and the sealing key locks their scores, so that the secret alone brings
// both back.

import { utf8 } from './bytes.ts'

export const SECRET_BYTES = 32

export type Identity = {
  // The public half of the signing key, as the protocol writes it.
  key: string
  signing: CryptoKey
  sealing: CryptoKey
}

export function newSecret(): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(SECRET_BYTES))
}

// A key made from another for one purpose, by HKDF.
export async function derive(
  from: Uint8Array<ArrayBuffer>,
  purpose: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const root = await crypto.subtle.importKey('raw', from, 'HKDF', false, [
    'deriveBits',
  ])
  const made = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(),
      info: utf8(`gakufu-1 ${purpose}`),
    },
    root,
    256,
  )
  return new Uint8Array(made)
}

// What stands before an Ed25519 private key's 32 bytes in PKCS #8, the one
// form Web Crypto imports such a key from.
const PKCS8_ED25519 = [
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04,
  0x22, 0x04, 0x20,
]

function importSigning(seed: Uint8Array, isReadable: boolean) {
  return crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from([...PKCS8_ED25519, ...seed]),
    'Ed25519',
    isReadable,
    ['sign'],
  )
}

// The keys are made so that no script can read them out again: the browser
// stores them and signs and seals with them, and that is all.
export async function identityOf(
  secret: Uint8Array<ArrayBuffer>,
): Promise<Identity> {
  const seed = await derive(secret, 'signing')
  // The public half is read from a copy that can be read.
  const { x } = await crypto.subtle.exportKey(
    'jwk',
    await importSigning(seed, true),
  )
  if (!x) throw new Error('The signing key has no public half')
  const sealing = await crypto.subtle.importKey(
    'raw',
    await derive(secret, 'sealing'),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  )
  return { key: x, signing: await importSigning(seed, false), sealing }
}
