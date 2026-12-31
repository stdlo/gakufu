import assert from 'node:assert/strict'
import { test } from 'node:test'
import { odeToJoy, scoreToFile } from '@gakufu/core'
import {
  AddressError,
  CodeError,
  handoverIn,
  handoverOf,
  handoverText,
  identityOf,
  inviteOf,
  newHandover,
  newSecret,
  PhraseError,
  phraseOf,
  placeAddress,
  secretOf,
} from '../src/index.ts'
import {
  authorization,
  conditionOf,
  newInvite,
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
    new PhraseError('A word is wrong, or out of order.'),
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
  const [, signature = ''] = /\.([\w-]+)$/.exec(header) ?? []
  const signer = { key: identity.key, signature }
  assert.deepEqual(await signerOf(header, asked, 1300), signer)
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

test('an invite code is taken however it is typed, and one that can’t be one says so', () => {
  const code = 'AB1D0FGH23456789'
  for (const typed of [
    'AB1D-0FGH-2345-6789',
    ' ab1d 0fgh 2345 6789 ',
    // Letters that are read as the digits they look like.
    'abLd-Ofgh-2345-6789',
  ]) {
    assert.equal(inviteOf(typed), code)
  }
  const isNone = new CodeError('A code has 16 letters and digits.')
  for (const typed of ['', 'AB1D-0FGH-2345', 'AB1D-0FGH-2345-678!']) {
    assert.throws(() => inviteOf(typed), isNone)
  }
})

test('invite codes are made in four groups of four, none like another', () => {
  const codes = Array.from({ length: 1000 }, newInvite)
  assert.equal(new Set(codes).size, 1000)
  for (const code of codes) {
    assert.match(code, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/)
    assert.equal(inviteOf(code), code.replaceAll('-', ''))
  }
})

test('a secret made ready to be handed over is sealed, under a name that says nothing of its code, and no two are alike', async () => {
  const secret = filled(1)
  const first = await newHandover(secret)
  const second = await newHandover(secret)
  assert.match(first.code, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/)
  assert.notEqual(first.code, second.code)
  assert.notEqual(first.name, second.name)
  assert.equal(first.name.includes(handoverOf(first.code)), false)
  assert.equal(first.sealed.length, 60)
  assert.equal(
    Buffer.from(first.sealed).includes(Buffer.from(secret.slice(0, 4))),
    false,
  )
})

test('the picture of a code says at which place it is good, and a picture of anything else is not taken for one', () => {
  const text = 'gakufu:https://place.example.org#7K2MQ9XD4TRB'
  assert.equal(
    handoverText('https://place.example.org', '7K2M-Q9XD-4TRB'),
    'gakufu:https://place.example.org#7K2M-Q9XD-4TRB',
  )
  for (const read of [
    text,
    'gakufu:https://place.example.org#7K2M-Q9XD-4TRB',
  ]) {
    assert.deepEqual(handoverIn(read), {
      address: 'https://place.example.org',
      code: '7K2MQ9XD4TRB',
    })
  }
  for (const other of [
    '',
    'https://place.example.org#7K2MQ9XD4TRB',
    'gakufu:https://place.example.org',
    'gakufu:https://place.example.org#7K2M',
    'gakufu:http://place.example.org#7K2MQ9XD4TRB',
    `${text}#more`,
  ]) {
    assert.equal(handoverIn(other), undefined)
  }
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
    new AddressError('The address must start with https://.'),
  )
  assert.throws(
    () => placeAddress('not an address'),
    new AddressError('Not an address.'),
  )
})
