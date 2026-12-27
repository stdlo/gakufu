import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const WORKER = 'sw.js'

// Writes the service worker into the finished build, with the list of
// the build's files to keep for offline use and a name made from their
// contents, so an installed app fetches them again whenever any of them
// has changed: the page and the icon as much as the scripts.
function serviceWorker(): Plugin {
  let outDir = ''
  return {
    name: 'gakufu-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const built = readdirSync(outDir, { recursive: true, encoding: 'utf8' })
        .map((file) => file.split(sep).join('/'))
        .filter((file) => file !== WORKER)
        .filter((file) => statSync(join(outDir, file)).isFile())
        .toSorted()
      const hash = createHash('sha256')
      for (const file of built) {
        hash.update(file).update(readFileSync(join(outDir, file)))
      }
      const files = built.map((file) => (file === 'index.html' ? './' : file))
      const worker = readFileSync(
        new URL('./serviceWorker.js', import.meta.url),
        'utf8',
      )
      writeFileSync(
        join(outDir, WORKER),
        `const VERSION = ${JSON.stringify(`gakufu-${hash.digest('hex').slice(0, 12)}`)}\n` +
          `const FILES = ${JSON.stringify(files)}\n${worker}`,
      )
    },
  }
}

export default defineConfig({
  // Relative addresses, so the build works from any folder of a server.
  base: './',
  // GitHub's workflow names the commit it builds.
  define: {
    __BUILD__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? 'dev'),
  },
  plugins: [react(), serviceWorker()],
})
