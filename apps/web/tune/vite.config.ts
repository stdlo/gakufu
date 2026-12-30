// The development server with the tuning panel over the app: `pnpm tune`.
// The app's own configuration knows nothing of it, so neither `pnpm dev` nor
// a build has any of it.

import { fileURLToPath } from 'node:url'
import { mergeConfig } from 'vite'
import app from '../vite.config.ts'
import { tuning } from './tuning.ts'

export default mergeConfig(app, {
  // Its own, or it and `pnpm dev` would each clear away the other's.
  cacheDir: 'node_modules/.vite-tune',
  plugins: [
    tuning(fileURLToPath(new URL('../../../tuned.json', import.meta.url))),
  ],
})
