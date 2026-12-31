// Marks an account as an admin of the place, which no request can do:
// `node src/admin.ts`. With nothing given it is the first person who joined,
// and otherwise the one with that key. Options for wrangler, such as
// `--local`, come last; `ownStore.ts` says which place it is.

import { runOnOwn } from './ownStore.ts'

const [first = '', ...rest] = process.argv.slice(2)
// An Ed25519 public key, as a place writes it.
const isKey = /^[\w-]{43}$/.test(first)
if (first && !isKey && !first.startsWith('--')) {
  throw new Error('Not a key: node src/admin.ts <key>, or no key at all')
}
const options = isKey || !first ? rest : [first, ...rest]
const whose = isKey
  ? `'${first}'`
  : '(SELECT key FROM owners ORDER BY first_seen, rowid LIMIT 1)'

const [marked] = runOnOwn(
  `UPDATE owners SET is_admin = 1 WHERE key = ${whose}
   RETURNING key, first_seen`,
  options,
)
if (!marked) {
  throw new Error(
    isKey ? 'Nobody with that key has joined.' : 'Nobody has joined yet.',
  )
}
const joined = new Date(Number(marked.first_seen) * 1000).toLocaleDateString(
  'en-GB',
  { day: 'numeric', month: 'long', year: 'numeric' },
)
const who = isKey ? 'That person' : 'The first person who joined'
console.log(`${who}, on ${joined}, is now an admin.`)
console.log(`Their key is ${String(marked.key)}`)
