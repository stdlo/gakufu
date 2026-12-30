// How a person's secret comes to a new device of theirs. A device that has
// it makes a code, leaves the secret at the place sealed with a key made
// from that code, and shows the code, as letters and as a picture that holds
// them. The new device reads either, takes what was left, and opens it. The
// place gives it out once, for a few minutes, so the code is worth nothing
// after that; and it is never told the code.

import { toBase64Url, utf8 } from './bytes.ts'
import { codeOf, newCode } from './codes.ts'
import { placeAddress, PlaceLies, takeHandover } from './client.ts'
import { derive } from './identity.ts'
import { sealBytes, unsealBytes } from './sealing.ts'

// 60 random bits: few enough to type. Whoever has a copy of what the place
// held can try codes for as long as they like, so each try is made to cost
// `ROUNDS` of hashing, which puts all of them out of anyone's reach.
const LENGTH = 12
const ROUNDS = 600_000

const SEALED_AS = utf8('gakufu-1\nhandover')

// What a code stands for: the name the secret is left under at the place,
// which says nothing of the code, and the key it is sealed with.
async function madeFrom(
  code: string,
): Promise<{ name: string; key: CryptoKey }> {
  const typed = await crypto.subtle.importKey(
    'raw',
    utf8(code),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  // The salt keeps tables made for something else from being of use. It need
  // not differ between codes, which are random and never used again.
  const salt = utf8('gakufu-1 handover')
  const root = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS },
      typed,
      256,
    ),
  )
  const key = await crypto.subtle.importKey(
    'raw',
    await derive(root, 'handover sealing'),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  )
  return { name: toBase64Url(await derive(root, 'handover name')), key }
}

// A secret made ready to be handed over: the code to show, and what is left
// at the place, under what name.
type Handover = {
  code: string
  name: string
  sealed: Uint8Array<ArrayBuffer>
}

export async function newHandover(
  secret: Uint8Array<ArrayBuffer>,
): Promise<Handover> {
  const code = newCode(LENGTH)
  const { name, key } = await madeFrom(handoverOf(code))
  return { code, name, sealed: await sealBytes(key, SEALED_AS, secret) }
}

// The code as it is used, however it was typed.
export function handoverOf(typed: string): string {
  return codeOf(typed, LENGTH)
}

// Takes the secret that was left at a place for a code, as `handoverOf`
// gives it.
export async function secretLeft(
  address: string,
  code: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const { name, key } = await madeFrom(code)
  const sealed = await takeHandover(address, name)
  try {
    return await unsealBytes(key, SEALED_AS, sealed)
  } catch {
    throw new PlaceLies('What was left was not sealed for this code')
  }
}

// What the picture of a code holds: the place's address and the code. It is
// no web address, which a phone's own camera would open and a browser would
// then keep.
const SCHEME = 'gakufu:'

export function handoverText(address: string, code: string): string {
  return `${SCHEME}${address}#${code}`
}

// What a picture's text says of a handover, or nothing where the text is of
// something else.
export function handoverIn(
  text: string,
): { address: string; code: string } | undefined {
  const [address, code, ...more] = text.slice(SCHEME.length).split('#')
  if (!text.startsWith(SCHEME) || !address || !code || more.length > 0) {
    return undefined
  }
  try {
    return { address: placeAddress(address), code: handoverOf(code) }
  } catch {
    return undefined
  }
}
