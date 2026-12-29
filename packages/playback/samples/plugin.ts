// What a build of anything that plays the sampled sounds needs: the
// recordings among its files, and their addresses in its code.

import type { Plugin } from 'vite'
import { SERVED_FROM, servedFile, servedSamples } from './served.ts'

const TYPES: Record<string, string> = { mp3: 'audio/mpeg', wav: 'audio/wav' }

export function sampledSounds(): Plugin {
  const served = servedSamples()
  const addresses = Object.values(served).flatMap(({ files }) =>
    files.map(({ address }) => address),
  )
  return {
    name: 'gakufu-sampled-sounds',
    config: () => ({ define: { __SAMPLES__: JSON.stringify(served) } }),
    // The development server hands each recording out when it is asked
    // for, from whatever folder the page is in.
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const { pathname } = new URL(request.url ?? '/', 'http://localhost')
        const at = pathname.indexOf(SERVED_FROM)
        const address = at < 0 ? undefined : pathname.slice(at)
        if (address === undefined || !addresses.includes(address)) {
          next()
          return
        }
        servedFile(address).then((bytes) => {
          const type = TYPES[address.slice(address.lastIndexOf('.') + 1)]
          response.setHeader('Content-Type', type ?? 'application/octet-stream')
          response.end(bytes)
        }, next)
      })
    },
    async generateBundle() {
      for (const address of addresses) {
        const source = await servedFile(address)
        if (source) this.emitFile({ type: 'asset', fileName: address, source })
      }
    },
  }
}
