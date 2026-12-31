// A signed request: `Authorization: Gakufu <key>.<seconds>.<signature>`.
// There is no sign-up and no session: the key that signs is who asks.

import { fromBase64Url, sha256Hex, toBase64Url, utf8 } from './bytes.ts'
import { PROTOCOL } from './contract.ts'
import type { Identity } from './identity.ts'

// How long a place takes a signature for, in seconds either side of its own
// clock.
export const SIGNED_FOR = 300

const SCHEME = 'Gakufu'

// What of a request is signed, besides the time.
export type Asked = {
  // The address of the place it is made to, as that place states it.
  address: string
  method: string
  // The path, with its query.
  path: string
  // The condition a write is made on, as `conditionOf` gives it.
  condition: string
  // The body, or its SHA-256 in hex where whoever stores the body checks it
  // against that, so that a large one is not read to know who sent it.
  body: Uint8Array<ArrayBuffer> | { sha256: string }
}

// The condition a write is made on: the revision it replaces, `*` for a
// score the place is not to have yet, and nothing for a request with none.
export function conditionOf(headers: Headers): string {
  if (headers.get('If-None-Match') === '*') return '*'
  return headers.get('If-Match')?.replaceAll('"', '') ?? ''
}

// The bytes a signature is made over and checked against, which this one
// function builds for both: seven lines, joined by a line feed.
//
//   gakufu-1              the protocol and its version
//   https://place.example the place's address, as its description states it
//   PUT                   the method
//   /v1/library/abc       the path, with its query
//   1798502400            the seconds of the signer's clock
//   3                     the condition, as `conditionOf` gives it
//   9f86d0…               the SHA-256 of the body, in hex
//
// The address makes a request for one place worth nothing at another. The
// condition makes a write worth nothing twice: it is taken only while the
// score is at the revision it names, which the write itself ends. An
// admin's change is taken once by its signature. A read can be asked again
// within `SIGNED_FOR`, which gives out only what is there, and so can the
// key's own making known, which changes nothing.
async function signedLines(
  asked: Asked,
  seconds: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const lines = [
    `gakufu-${PROTOCOL}`,
    asked.address,
    asked.method,
    asked.path,
    seconds,
    asked.condition,
    'sha256' in asked.body ? asked.body.sha256 : await sha256Hex(asked.body),
  ]
  return utf8(lines.join('\n'))
}

// The header that signs a request as `identity`, at `seconds` of the clock.
// What it signs is what `signedLines` says.
export async function authorization(
  identity: Identity,
  asked: Asked,
  seconds: number,
): Promise<string> {
  const signature = await crypto.subtle.sign(
    'Ed25519',
    identity.signing,
    await signedLines(asked, String(seconds)),
  )
  const signed = toBase64Url(new Uint8Array(signature))
  return `${SCHEME} ${identity.key}.${seconds}.${signed}`
}

// Who signed a request, with the signature, which is one text for one request,
// or why it is not taken.
export type Signer =
  | { key: string; signature: string }
  | { refused: 'unsigned' | 'clock' }

// Checks a request's header against what `signedLines` says of the request
// as the place received it: the place's own address, and the method, path,
// condition, and body that arrived. A good signature made further than
// `SIGNED_FOR` from `now`, in seconds, is refused for its clock.
export async function signerOf(
  header: string | null,
  asked: Asked,
  now: number,
): Promise<Signer> {
  const [scheme, token = ''] = (header ?? '').split(' ')
  const [key, seconds, signature] = token.split('.')
  if (scheme !== SCHEME || !key || !seconds || !signature) {
    return { refused: 'unsigned' }
  }
  if (!/^\d+$/.test(seconds)) return { refused: 'unsigned' }
  let made: Uint8Array<ArrayBuffer>
  try {
    made = fromBase64Url(signature)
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
      made,
      await signedLines(asked, seconds),
    )
    if (!isGood) return { refused: 'unsigned' }
  } catch {
    // What is not a key or a signature at all.
    return { refused: 'unsigned' }
  }
  if (Math.abs(now - Number(seconds)) > SIGNED_FOR) return { refused: 'clock' }
  return { key, signature: toBase64Url(made) }
}
