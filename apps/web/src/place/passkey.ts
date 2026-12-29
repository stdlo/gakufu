// A passkey as a way back to the secret: the passkey gives bytes only it
// can give (WebAuthn's PRF extension), the secret is wrapped with them,
// and the place holds the wrapped secret. A passkey lives in the device's
// keychain, outside what a cleared browser loses.

import {
  PASSKEY_INPUT,
  passkeyName,
  placeOf,
  readWrapped,
  unwrapSecret,
  wrapSecret,
  type Identity,
} from '@gakufu/place'

// Why a passkey was not made or not used. Its message is for the person.
export class PasskeyError extends Error {}

const CANNOT_HOLD = 'This passkey can’t bring scores back. Use the words.'

// Whether this browser can make a passkey that holds the secret. One that
// has passkeys and does not say whether they give the bytes is tried: the
// passkey itself then says.
export async function holdsSecret(): Promise<boolean> {
  if (!('PublicKeyCredential' in window)) return false
  if (!('getClientCapabilities' in PublicKeyCredential)) return true
  const capabilities = await PublicKeyCredential.getClientCapabilities()
  return capabilities['extension:prf'] ?? true
}

function random(bytes: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(bytes))
}

function publicKeyOf(credential: Credential | null): PublicKeyCredential {
  if (!(credential instanceof PublicKeyCredential)) {
    throw new PasskeyError('No passkey was used.')
  }
  return credential
}

async function asked<T>(ask: () => Promise<T>): Promise<T> {
  try {
    return await ask()
  } catch (error) {
    // The person closed the browser's question, or the browser refused it.
    if (error instanceof DOMException) {
      throw new PasskeyError('No passkey was used.')
    }
    throw error
  }
}

// The passkey that the person picks, or the one named, with the bytes it
// gives.
async function read(
  only?: ArrayBuffer,
): Promise<{ id: ArrayBuffer; given: Uint8Array<ArrayBuffer> }> {
  const credential = publicKeyOf(
    await asked(() =>
      navigator.credentials.get({
        publicKey: {
          challenge: random(32),
          userVerification: 'required',
          ...(only && {
            allowCredentials: [{ type: 'public-key', id: only }],
          }),
          extensions: { prf: { eval: { first: PASSKEY_INPUT } } },
        },
      }),
    ),
  )
  const given = credential.getClientExtensionResults().prf?.results?.first
  if (!given) throw new PasskeyError(CANNOT_HOLD)
  const bytes = given instanceof ArrayBuffer ? given : given.buffer
  return { id: credential.rawId, given: new Uint8Array(bytes).slice() }
}

// Makes a passkey on this device, has the place hold the secret wrapped
// by it, and proves the way back once: the passkey is read again, and what
// the place holds opens with it as the secret.
export async function addPasskey(
  address: string,
  identity: Identity,
  secret: Uint8Array<ArrayBuffer>,
): Promise<void> {
  const made = publicKeyOf(
    await asked(() =>
      navigator.credentials.create({
        publicKey: {
          challenge: random(32),
          rp: { name: 'Gakufu' },
          user: {
            id: random(16),
            name: new URL(address).host,
            displayName: 'Gakufu scores',
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: {
            residentKey: 'required',
            userVerification: 'required',
          },
          extensions: { prf: { eval: { first: PASSKEY_INPUT } } },
        },
      }),
    ),
  )
  const { given } = await read(made.rawId)
  const name = await passkeyName(new Uint8Array(made.rawId))
  await placeOf(address, identity).keepWrapped(
    name,
    await wrapSecret(given, secret),
  )
  const held = await readWrapped(address, name)
  const back = held && (await unwrapSecret(given, held))
  if (!back || back.join() !== secret.join()) {
    throw new PasskeyError('The place did not keep it. Use the words.')
  }
}

// The secret that a passkey of the person's holds at a place.
export async function secretByPasskey(
  address: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const { id, given } = await read()
  const held = await readWrapped(address, await passkeyName(new Uint8Array(id)))
  if (!held) throw new PasskeyError('This place has nothing for that passkey.')
  return unwrapSecret(given, held)
}
