// Makes invite codes, each of which lets one new person in, once:
// `node src/invite.ts <how many>`. The place is given their hashes, and the
// codes are shown here and nowhere again. Options for wrangler, such as
// `--local`, come after the number; `ownStore.ts` says which place it is.

import { inviteHash, inviteOf, newInvite } from '@gakufu/place/protocol'
import { runOnOwn } from './ownStore.ts'

const MOST = 100

const [typed, ...options] = process.argv.slice(2)
const count = Number(typed)
if (!Number.isInteger(count) || count < 1 || count > MOST) {
  throw new Error(`Say how many, from 1 to ${MOST}: node src/invite.ts 10`)
}

const codes = Array.from({ length: count }, newInvite)
const hashes = await Promise.all(
  codes.map((code) => inviteHash(inviteOf(code))),
)
const rows = hashes.map((hash) => `('${hash}', unixepoch())`)
const statement = `INSERT INTO invites (hash, made) VALUES ${rows.join(', ')}`

runOnOwn(statement, options)
console.log('Each lets one new person in, once. They are not shown again.\n')
console.log(codes.join('\n'))
