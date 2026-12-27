import { startService } from './service.ts'
import { readSettings } from './settings.ts'

const service = await startService(readSettings(process.env))
console.log(`The import service listens on port ${service.port}`)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    service.stop().catch(console.error)
  })
}
