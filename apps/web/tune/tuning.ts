import { writeFile } from 'node:fs/promises'
import type { Plugin } from 'vite'

// Puts the tuning panel on the development server's page, and writes what is
// kept in it to `file`. It comes over the server's own socket, which no other
// site can write to.
export function tuning(file: string): Plugin {
  return {
    name: 'gakufu-tuning',
    apply: 'serve',
    // Found only once the page is open, it would have the page load twice.
    config: () => ({ optimizeDeps: { include: ['dialkit/vanilla'] } }),
    transformIndexHtml: () => [
      {
        tag: 'script',
        attrs: { type: 'module', src: '/tune/panel.ts' },
        injectTo: 'body',
      },
    ],
    configureServer({ ws, config }) {
      ws.on('gakufu:keep', (tuned: unknown, client) => {
        writeFile(file, `${JSON.stringify(tuned, null, 2)}\n`).then(
          () => client.send('gakufu:kept'),
          (error: Error) => config.logger.error(error.message),
        )
      })
    },
  }
}
