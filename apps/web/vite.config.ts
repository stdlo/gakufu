import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// What `public/` adds to the build beside the bundle.
const PUBLIC_FILES = ['manifest.webmanifest', 'icon.svg']

// Writes the service worker into the build with the list of files to
// keep for offline use. The bundle's file names carry a hash of their
// content, so the list changes whenever the app does.
function serviceWorker(): Plugin {
  return {
    name: 'gakufu-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = ['./', ...PUBLIC_FILES, ...Object.keys(bundle)].filter(
        (file) => file !== 'index.html',
      )
      const page = bundle['index.html']
      const version = createHash('sha256')
        .update(files.join('\n'))
        .update(page?.type === 'asset' ? page.source : '')
        .digest('hex')
        .slice(0, 12)
      const worker = readFileSync(
        new URL('./serviceWorker.js', import.meta.url),
        'utf8',
      )
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source:
          `const VERSION = ${JSON.stringify(`gakufu-${version}`)}\n` +
          `const FILES = ${JSON.stringify(files)}\n${worker}`,
      })
    },
  }
}

export default defineConfig({
  // Relative addresses, so the build works from any folder of a server.
  base: './',
  plugins: [react(), serviceWorker()],
})
