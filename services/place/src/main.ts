import { startPlace } from './server.ts'
import { readSettings } from './settings.ts'

const file = process.env.PLACE_DB
if (!file) throw new Error('PLACE_DB is not set')
const port = Number(process.env.PLACE_PORT ?? 8718)
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error('PLACE_PORT must be a whole number from 1 to 65535')
}

const place = await startPlace(
  readSettings(process.env),
  file,
  port,
  process.env.PLACE_FILES || undefined,
)
console.log(`The server listens on port ${place.port}`)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    place.stop().catch(console.error)
  })
}
