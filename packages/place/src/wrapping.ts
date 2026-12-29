// A person's secret wrapped by a passkey, for a place to hold: the passkey
// gives 32 bytes that only it can give (WebAuthn's PRF extension), a key is
// made from them, and the secret is sealed under it. The place never checks
// a passkey: it holds the wrapped secret under a hash of the passkey's id,
// and hands it to whoever asks by that name.

import { sha256, toBase64Url, utf8 } from './bytes.ts'
import { derive } from './identity.ts'

// What a passkey is asked to evaluate, the same every time, so that it
// gives the same bytes every time.
export const PASSKEY_INPUT = utf8('gakufu-1 passkey')

// Thrown when what a place handed out does not open with this passkey.
export class WrapError extends Error {}

const NONCE_BYTES = 12

// The name a place keeps a passkey's wrapped secret under.
export async function passkeyName(
  id: Uint8Array<ArrayBuffer>,
): Promise<string> {
  return toBase64Url(await sha256(id))
}

async function wrappingKey(given: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    await derive(given, 'wrapping'),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function wrapSecret(
  given: Uint8Array<ArrayBuffer>,
  secret: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES))
  const wrapped = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    await wrappingKey(given),
    secret,
  )
  return Uint8Array.from([...nonce, ...new Uint8Array(wrapped)])
}

export async function unwrapSecret(
  given: Uint8Array<ArrayBuffer>,
  wrapped: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  try {
    const secret = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: wrapped.slice(0, NONCE_BYTES) },
      await wrappingKey(given),
      wrapped.slice(NONCE_BYTES),
    )
    return new Uint8Array(secret)
  } catch {
    throw new WrapError('Not wrapped by this passkey')
  }
}
