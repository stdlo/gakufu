// A signed request: `Authorization: Gakufu <key>.<seconds>.<signature>`,
// where the signature is the key's own over five lines: `gakufu-1`, the
// method, the path with its query, the seconds, and the SHA-256 of the body.
// There is no sign-up and no session: the key that signs is who asks.

import { fromBase64Url, sha256Hex, toBase64Url, utf8 } from './bytes.ts'
import type { Identity } from './identity.ts'

// How long a place takes a signature for, in seconds either side of its own
// clock.
export const SIGNED_FOR = 300

const SCHEME = 'Gakufu'

async function signedLines(
  method: string,
  path: string,
  seconds: string,
  body: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const lines = ['gakufu-1', method, path, seconds, await sha256Hex(body)]
  return utf8(lines.join('\n'))
}

// The header that signs a request as `identity`, at `seconds` of the clock.
export async function authorization(
  identity: Identity,
  method: string,
  path: string,
  body: Uint8Array<ArrayBuffer>,
  seconds: number,
): Promise<string> {
  const signature = await crypto.subtle.sign(
    'Ed25519',
    identity.signing,
    await signedLines(method, path, String(seconds), body),
  )
  const signed = toBase64Url(new Uint8Array(signature))
  return `${SCHEME} ${identity.key}.${seconds}.${signed}`
}

// The key that signed a request, or nothing when the header is not a good
// signature of it made within `SIGNED_FOR` of `now`, in seconds.
export async function signerOf(
  header: string | null,
  method: string,
  path: string,
  body: Uint8Array<ArrayBuffer>,
  now: number,
): Promise<string | undefined> {
  const [scheme, token = ''] = (header ?? '').split(' ')
  const [key, seconds, signature] = token.split('.')
  if (scheme !== SCHEME || !key || !seconds || !signature) return undefined
  if (!/^\d+$/.test(seconds)) return undefined
  if (Math.abs(now - Number(seconds)) > SIGNED_FOR) return undefined
  try {
    const signedBy = await crypto.subtle.importKey(
      'raw',
      fromBase64Url(key),
      'Ed25519',
      false,
      ['verify'],
    )
    const isGood = await crypto.subtle.verify(
      'Ed25519',
      signedBy,
      fromBase64Url(signature),
      await signedLines(method, path, seconds, body),
    )
    return isGood ? key : undefined
  } catch {
    // What is not a key or a signature at all.
    return undefined
  }
}
