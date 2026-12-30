import assert from 'node:assert/strict'
import { test } from 'node:test'
import { odeToJoy, scoreToFile } from '@gakufu/core'
import {
  AddressError,
  identityOf,
  newSecret,
  passkeyName,
  PhraseError,
  phraseOf,
  placeAddress,
  secretOf,
  unwrapSecret,
  WrapError,
  wrapSecret,
} from '../src/index.ts'
import {
  authorization,
  conditionOf,
  signerOf,
  type Asked,
} from '../src/protocol.ts'
import { seal, SealError, unseal } from '../src/sealing.ts'

const filled = (byte: number) => new Uint8Array(32).fill(byte)
const repeated = (word: string, times: number) =>
  Array.from({ length: times }, () => word)

test('a secret is written as the 24 words BIP-39 gives it', async () => {
  assert.deepEqual(await phraseOf(filled(0x00)), [
    ...repeated('abandon', 23),
    'art',
  ])
  assert.deepEqual(await phraseOf(filled(0xff)), [
    ...repeated('zoo', 23),
    'vote',
  ])
  assert.equal(
    (await phraseOf(filled(0x7f))).join(' '),
    'legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth title',
  )
  assert.equal(
    (await phraseOf(filled(0x80))).join(' '),
    'letter advice cage absurd amount doctor acoustic avoid letter advice cage absurd amount doctor acoustic avoid letter advice cage absurd amount doctor acoustic bless',
  )
})

test('the words give the secret back, however they are spaced and capitalized', async () => {
  const typed = `  Legal winner thank year wave sausage worth useful legal
    winner thank year wave sausage worth useful legal winner thank year wave
    sausage worth TITLE `
  assert.deepEqual(await secretOf(typed), filled(0x7f))
})

test('words that are too few, not of the list, or wrong say which', async () => {
  const words = await phraseOf(filled(0x7f))
  await assert.rejects(
    secretOf(words.slice(1).join(' ')),
    new PhraseError('24 words are needed.'),
  )
  await assert.rejects(
    secretOf(['legle', ...words.slice(1)].join(' ')),
    new PhraseError('“legle” is not one of the words.'),
  )
  await assert.rejects(
    secretOf([...words.slice(0, 23), 'useful'].join(' ')),
    new PhraseError('A word is wrong, or out of its place.'),
  )
})

test('one secret always makes the same key, and another secret another', async () => {
  const hers = await identityOf(filled(1))
  const again = await identityOf(filled(1))
  const other = await identityOf(filled(2))
  assert.equal(hers.key, again.key)
  assert.notEqual(hers.key, other.key)
  const sealed = await seal(
    hers.sealing,
    { id: 'a', rev: 1, kind: 'score' },
    'x',
  )
  assert.equal(
    await unseal(again.sealing, { id: 'a', rev: 1, kind: 'score' }, sealed),
    'x',
  )
})

test('the keys cannot be read out of the browser again', async () => {
  const { signing, sealing } = await identityOf(newSecret())
  await assert.rejects(crypto.subtle.exportKey('pkcs8', signing))
  await assert.rejects(crypto.subtle.exportKey('raw', sealing))
})

test('a sealed score opens only with its key, as the score, revision, and kind it was sealed as', async () => {
  const { sealing } = await identityOf(filled(1))
  const stranger = await identityOf(filled(2))
  const file = scoreToFile(odeToJoy())
  const sealed = await seal(sealing, { id: 'a', rev: 2, kind: 'score' }, file)
  assert.equal(
    await unseal(sealing, { id: 'a', rev: 2, kind: 'score' }, sealed),
    file,
  )
  for (const [key, bound] of [
    [stranger.sealing, { id: 'a', rev: 2, kind: 'score' }],
    [sealing, { id: 'b', rev: 2, kind: 'score' }],
    [sealing, { id: 'a', rev: 1, kind: 'score' }],
    [sealing, { id: 'a', rev: 2, kind: 'deleted' }],
  ] as const) {
    await assert.rejects(unseal(key, bound, sealed), SealError)
  }
})

test('a sealed score holds none of its words in the clear', async () => {
  const { sealing } = await identityOf(newSecret())
  const sealed = await seal(
    sealing,
    { id: 'a', rev: 1, kind: 'score' },
    scoreToFile(odeToJoy()),
  )
  const read = new TextDecoder('latin1').decode(sealed)
  assert.equal(read.includes('Ode to Joy'), false)
  assert.equal(read.includes('gakufu'), false)
})

test('a signature is good for its key, its place, its request, its condition, and its body, within five minutes', async () => {
  const identity = await identityOf(filled(1))
  const asked: Asked = {
    address: 'https://place.example',
    method: 'PUT',
    path: '/v1/library/a',
    condition: '3',
    body: Uint8Array.from([1, 2, 3]),
  }
  const header = await authorization(identity, asked, 1000)
  assert.deepEqual(await signerOf(header, asked, 1300), { key: identity.key })
  assert.deepEqual(await signerOf(header, asked, 1301), { refused: 'clock' })
  assert.deepEqual(await signerOf(header, asked, 699), { refused: 'clock' })
  const others: Partial<Asked>[] = [
    { address: 'https://another.example' },
    { method: 'DELETE' },
    { path: '/v1/library/b' },
    { condition: '4' },
    { condition: '*' },
    { condition: '' },
    { body: Uint8Array.from([1, 2, 4]) },
  ]
  for (const other of others) {
    assert.deepEqual(await signerOf(header, { ...asked, ...other }, 1000), {
      refused: 'unsigned',
    })
  }
  const other = await identityOf(filled(2))
  const forged = header.replace(identity.key, other.key)
  for (const bad of [forged, 'Gakufu a.b.c', null]) {
    assert.deepEqual(await signerOf(bad, asked, 1000), { refused: 'unsigned' })
  }
})

test('the condition that is signed is the revision a write replaces, a star for a new score, and nothing for a request with neither', () => {
  assert.equal(conditionOf(new Headers({ 'If-Match': '"3"' })), '3')
  assert.equal(conditionOf(new Headers({ 'If-None-Match': '*' })), '*')
  assert.equal(conditionOf(new Headers()), '')
})

test('a secret wrapped by a passkey opens with what that passkey gives, and with nothing else', async () => {
  const secret = filled(5)
  const wrapped = await wrapSecret(filled(8), secret)
  assert.equal(wrapped.length, 60)
  assert.deepEqual(await unwrapSecret(filled(8), wrapped), secret)
  await assert.rejects(unwrapSecret(filled(9), wrapped), WrapError)
  assert.equal(
    await passkeyName(Uint8Array.from([1, 2, 3])),
    'A5BYxvLAy0ksUzsKTRTvd8wPeKvMztUofYShogEc-4E',
  )
})

test('a place’s address is HTTPS with no path, or this computer itself', () => {
  assert.equal(
    placeAddress(' place.example.org/ '),
    'https://place.example.org',
  )
  assert.equal(
    placeAddress('https://place.example.org/v1/place'),
    'https://place.example.org',
  )
  assert.equal(placeAddress('http://localhost:8718'), 'http://localhost:8718')
  assert.throws(
    () => placeAddress('http://place.example.org'),
    new AddressError('A place needs HTTPS.'),
  )
  assert.throws(
    () => placeAddress('not an address'),
    new AddressError('Not an address.'),
  )
})
