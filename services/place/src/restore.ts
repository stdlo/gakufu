// Puts a backup of the Node place's SQLite file back, as a store with an
// id of its own: `node src/restore.ts <backup>`, with `PLACE_DB` naming
// where the place keeps its scores. A device takes a store with the id it
// remembers for the one it synced with, and passes over every score that
// stands at the revision it remembers. A backup is an earlier state under
// that same id, so without a new one an edit made since on one device
// could replace another device's with no second copy.

import { constants, copyFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const [backup] = process.argv.slice(2)
const file = process.env.PLACE_DB
if (!backup) throw new Error('Name the backup: node src/restore.ts <backup>')
if (!file) throw new Error('PLACE_DB is not set')

// A file that is there is left as it is: whoever restores moves it away
// first, so that nothing is written over.
copyFileSync(backup, file, constants.COPYFILE_EXCL)
const database = new DatabaseSync(file)
database.exec('UPDATE store SET id = lower(hex(randomblob(16)))')
database.close()
console.log(`${file} holds the backup, as a store with a new id`)
