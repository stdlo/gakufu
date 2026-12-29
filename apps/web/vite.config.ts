import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const WORKER = 'sw.js'
// Where the build puts what only the transcriber needs: its worker, the
// model, and the model's runtime, which are fetched when it is first used.
const LATER = 'later/'
// Where the build puts what is fetched by itself when it is first used: a
// look's font, and the list of what changed.
const ALONE = 'alone/'
// The licences of what the app is made with, fetched when they are opened.
const LICENCES = 'licences.txt'

// Whether a file the build is putting out is one of those: a font in a
// look's folder, or the changelog.
function isUsedAlone(sources: string[]): boolean {
  return sources.some(
    (source) =>
      source.includes('src/looks/fonts/') || source.endsWith('CHANGELOG.md'),
  )
}

// Writes the service worker into the finished build, with the list of
// the build's files to keep for offline use and a name made from their
// contents, so an installed app fetches them again whenever any of them
// has changed: the page and the icon as much as the scripts. The files
// fetched later are listed apart, to be kept once they have been used:
// those the transcriber needs together, and those used alone.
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
      const isLater = (file: string) =>
        file.startsWith(LATER) || file.startsWith(ALONE)
      const files = built
        .filter((file) => !isLater(file) && file !== LICENCES)
        .map((file) => (file === 'index.html' ? './' : file))
      const later = built.filter((file) => file.startsWith(LATER))
      const alone = built.filter((file) => file.startsWith(ALONE))
      const worker = readFileSync(
        new URL('./serviceWorker.js', import.meta.url),
        'utf8',
      )
      writeFileSync(
        join(outDir, WORKER),
        `const VERSION = ${JSON.stringify(`gakufu-${hash.digest('hex').slice(0, 12)}`)}\n` +
          `const FILES = ${JSON.stringify(files)}\n` +
          `const LATER = ${JSON.stringify(later)}\n` +
          `const ALONE = ${JSON.stringify(alone)}\n${worker}`,
      )
    },
  }
}

export default defineConfig({
  // Relative addresses, so the build works from any folder of a server.
  base: './',
  // The development server looks for packages from here before the page
  // opens. Found only when the transcriber starts, its own would have the
  // page reload in the middle of a take.
  optimizeDeps: { entries: ['index.html', 'src/transcribe.worker.ts'] },
  // GitHub's workflow names the commit it builds.
  define: {
    __BUILD__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? 'dev'),
  },
  plugins: [react(), serviceWorker()],
  build: {
    rolldownOptions: {
      output: {
        assetFileNames: ({ originalFileNames }) =>
          `${isUsedAlone(originalFileNames) ? ALONE : 'assets/'}[name]-[hash][extname]`,
      },
    },
  },
  worker: {
    rolldownOptions: {
      output: {
        entryFileNames: `${LATER}[name]-[hash].js`,
        assetFileNames: `${LATER}[name]-[hash][extname]`,
      },
    },
  },
})
